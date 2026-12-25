//! The mini window: a small companion that lives in a corner of the screen.
//!
//! The web view decides what the window shows and asks for a layout (see
//! `src/lib/miniWindow.ts`). This module decides where the window goes: the
//! app starts in its corner, slides to the nearest one when it is let go and
//! returns there when the screen changes. The full window is an ordinary one.
//!
//! The window is rebuilt on the main thread; a worker thread slides it and
//! reports back. The state must never be locked during a call that touches
//! the window, because such a call may wait for the other thread.

mod geometry;
#[cfg(windows)]
mod native;
#[cfg(not(windows))]
#[path = "mini_window/native_elsewhere.rs"]
mod native;

use geometry::{ease_out, Corner, Pin, Rect};
use native::{Handle, Screen};
use serde::{Deserialize, Serialize};
use std::fs;
use std::mem::replace;
use std::path::PathBuf;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, WebviewWindow,
    WindowEvent,
};

const WINDOW: &str = "main";
const FILE_NAME: &str = "window.json";
/// The full window, in logical pixels.
const FULL_SIZE: (f64, f64) = (1120.0, 760.0);
const FULL_MIN_SIZE: (f64, f64) = (360.0, 480.0);
/// Windows counts an invisible border as a part of ordinary windows.
const INVISIBLE_BORDER: f64 = 8.0;
/// A changing screen sends many messages; this is how long it has to be calm.
const CALM: Duration = Duration::from_millis(500);

/* ---- What the window looks like ----------------------------------------- */

/// Lengths are logical pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Area {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// A mini layout, as the web view describes it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Mini {
    width: f64,
    height: f64,
    /// Parts of the window that belong to it; empty means all of it.
    areas: Vec<Area>,
    corner: Corner,
    /// Slide to the nearest corner when the window is let go.
    snap: bool,
    /// Distance from the edges of the screen.
    gap: f64,
}

impl Default for Mini {
    fn default() -> Self {
        Self {
            width: 360.0,
            height: 420.0,
            areas: Vec::new(),
            corner: Corner::TopRight,
            snap: true,
            gap: 0.0,
        }
    }
}

impl Mini {
    fn has_shape_of(&self, other: &Self) -> bool {
        (self.width, self.height) == (other.width, other.height) && self.areas == other.areas
    }

    fn visible_areas(&self, scale: f64) -> Vec<Rect> {
        self.areas
            .iter()
            .map(|area| {
                let x = (area.x * scale).floor() as i32;
                let y = (area.y * scale).floor() as i32;
                Rect {
                    x,
                    y,
                    width: ((area.x + area.width) * scale).ceil() as i32 - x,
                    height: ((area.y + area.height) * scale).ceil() as i32 - y,
                }
            })
            .collect()
    }
}

/// The full window as it was last seen: outer position in physical pixels,
/// inner size in logical ones.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Full {
    x: i32,
    y: i32,
    width: f64,
    height: f64,
    maximized: bool,
}

impl Full {
    /// For the first time: in the middle of the screen, with room around it.
    fn first_on(screen: &Screen) -> Self {
        let room = |length: i32| f64::from(length) / screen.scale * 0.9;
        let width = FULL_SIZE.0.min(room(screen.area.width));
        let height = FULL_SIZE.1.min(room(screen.area.height));
        let size = ((width * screen.scale) as i32, (height * screen.scale) as i32);
        let rect = Rect::centered_in(size, screen.area);
        Self { x: rect.x, y: rect.y, width, height, maximized: false }
    }
}

/// Kept between runs.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Memory {
    mini: Mini,
    /// Where the window was let go; only without snapping to corners.
    pin: Option<Pin>,
    /// Its last place, which tells the monitor.
    seen: Option<Rect>,
    full: Option<Full>,
}

impl Memory {
    /// Where the mini window belongs on this screen.
    fn place_on(&self, screen: &Screen) -> Rect {
        let Mini { width, height, corner, snap, gap, .. } = self.mini;
        // Rounded up: a cut-off edge would show more than a transparent one.
        let size = ((width * screen.scale).ceil() as i32, (height * screen.scale).ceil() as i32);
        let pin = self.pin.filter(|_| !snap).unwrap_or_else(|| {
            Pin::in_corner(corner, screen.area, (gap * screen.scale).round() as i32)
        });
        pin.hang(size).clamped_into(screen.area)
    }
}

/* ---- What happens to it ------------------------------------------------- */

/// Work for the thread that moves the window.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Job {
    /// The pointer picked the window up.
    Lifted,
    /// The pointer let it go.
    Dropped,
    /// It belongs somewhere else now.
    Settle,
    /// The main thread has already put it where it belongs.
    Placed,
    /// Another resolution, scale or taskbar.
    #[cfg_attr(not(windows), allow(dead_code))]
    ScreenChanged,
}

/// Sent to the web view as the event `mini-window`.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Cue {
    Lifted,
    /// No corner means that the window may stay anywhere.
    Landed { corner: Option<Corner> },
}

struct Situation {
    is_mini: bool,
    memory: Memory,
}

pub struct MiniWindow {
    handle: Handle,
    situation: Mutex<Situation>,
    jobs: Sender<Job>,
    file: Option<PathBuf>,
}

impl MiniWindow {
    fn lock(&self) -> MutexGuard<'_, Situation> {
        self.situation.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn is_mini(&self) -> bool {
        self.lock().is_mini
    }

    fn send(&self, job: Job) {
        let _ = self.jobs.send(job);
    }

    /// Where the mini window belongs, and its areas in physical pixels.
    fn target(&self, near: Option<Rect>) -> Option<(Rect, Vec<Rect>)> {
        let screen = self.handle.screen(near)?;
        let situation = self.lock();
        situation.is_mini.then(|| {
            let memory = &situation.memory;
            (memory.place_on(&screen), memory.mini.visible_areas(screen.scale))
        })
    }

    /// Puts the mini window straight where it belongs.
    fn place(&self, mut near: Option<Rect>) {
        // On another monitor Windows applies the scale of that monitor after
        // the move and changes the size again, hence a second try.
        for _ in 0..2 {
            let Some((rect, areas)) = self.target(near.take()) else { return };
            self.handle.clip(&[]);
            self.handle.set_bounds(rect);
            self.handle.clip(&areas);
            if self.handle.bounds() == Some(rect) {
                return;
            }
        }
    }

    fn show_mini(&self, window: &WebviewWindow, mini: Mini) -> tauri::Result<()> {
        if !self.is_mini() {
            self.remember_full(window);
        }
        let (was_mini, before) = {
            let mut situation = self.lock();
            if situation.is_mini && situation.memory.mini == mini {
                return Ok(());
            }
            if mini.snap || mini.corner != situation.memory.mini.corner {
                // Choosing a corner ends the stay at any other place.
                situation.memory.pin = None;
            }
            (
                replace(&mut situation.is_mini, true),
                replace(&mut situation.memory.mini, mini.clone()),
            )
        };

        if was_mini && mini.has_shape_of(&before) {
            let starts_snapping = mini.snap && !before.snap;
            self.send(if starts_snapping { Job::Dropped } else { Job::Settle });
            return Ok(());
        }
        if was_mini {
            self.place(None);
        } else {
            window.hide()?;
            if window.is_maximized()? {
                window.unmaximize()?;
                window.hide()?;
            }
            window.set_min_size(None::<LogicalSize<f64>>)?;
            set_ordinary(window, false)?;
            self.handle.set_square(true);
            self.place(None);
            self.reveal(window)?;
        }
        self.send(Job::Placed);
        Ok(())
    }

    fn show_full(&self, window: &WebviewWindow) -> tauri::Result<()> {
        let full = {
            let mut situation = self.lock();
            if !replace(&mut situation.is_mini, false) {
                return Ok(());
            }
            situation.memory.full.clone()
        };
        let full = full.or_else(|| Some(Full::first_on(&self.handle.screen(None)?)));

        window.hide()?;
        self.handle.clip(&[]);
        self.handle.set_square(false);
        set_ordinary(window, true)?;
        if let Some(full) = full {
            // The position first: the scale depends on the monitor.
            window.set_position(PhysicalPosition::new(full.x, full.y))?;
            window.set_size(LogicalSize::new(full.width, full.height))?;
            if let (Some(bounds), Some(screen)) = (self.handle.bounds(), self.handle.screen(None)) {
                let border = (INVISIBLE_BORDER * screen.scale).round() as i32;
                self.handle.set_bounds(bounds.clamped_into(screen.area.grown(border)));
            }
            if full.maximized {
                window.maximize()?;
            }
        }
        window.set_min_size(Some(LogicalSize::new(FULL_MIN_SIZE.0, FULL_MIN_SIZE.1)))?;
        self.reveal(window)
    }

    fn reveal(&self, window: &WebviewWindow) -> tauri::Result<()> {
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        // It lives in the tray; showing a window adds it to the taskbar.
        window.set_skip_taskbar(true)?;
        if self.is_mini() {
            self.handle.raise();
        }
        Ok(())
    }

    fn remember_full(&self, window: &WebviewWindow) {
        let maximized = window.is_maximized().unwrap_or(false);
        let (Some(bounds), Some(screen), Ok(size)) =
            (self.handle.bounds(), self.handle.screen(None), window.inner_size())
        else {
            return;
        };
        let size = size.to_logical::<f64>(screen.scale);
        let mut situation = self.lock();
        let full = &mut situation.memory.full;
        *full = Some(if maximized {
            // The size to go back to is the one from before.
            let restored = full.take().unwrap_or_else(|| Full::first_on(&screen));
            Full { maximized, ..restored }
        } else {
            Full {
                x: bounds.x,
                y: bounds.y,
                width: size.width,
                height: size.height,
                maximized,
            }
        });
    }

    fn save(&self) {
        let Some(file) = &self.file else { return };
        let text = serde_json::to_string_pretty(&self.lock().memory);
        if let (Ok(text), Some(folder)) = (text, file.parent()) {
            let _ = fs::create_dir_all(folder);
            let _ = fs::write(file, text);
        }
    }

    /// Decides where the window stays now that it was let go.
    fn choose_place(&self) -> Option<Corner> {
        let bounds = self.handle.bounds()?;
        let area = self.handle.screen(None)?.area;
        let mut situation = self.lock();
        let memory = &mut situation.memory;
        if memory.mini.snap {
            memory.mini.corner = Corner::nearest(bounds, area);
            Some(memory.mini.corner)
        } else {
            memory.pin = Some(Pin::of_window(bounds.clamped_into(area), area));
            None
        }
    }

    /// Slides the window to where it belongs. A new job interrupts it.
    fn slide(&self, jobs: &Receiver<Job>) -> Option<Job> {
        let (to, areas) = self.target(None)?;
        let mut from = self.handle.bounds()?;
        if (from.width, from.height) != (to.width, to.height) {
            // It was carried to a monitor with another scale.
            from = Rect { x: from.x, y: from.y, ..to };
            self.handle.clip(&[]);
            self.handle.set_bounds(from);
        }
        self.handle.clip(&areas);

        let distance = from.distance_to(to);
        if distance > 1.0 && native::are_animations_on() {
            let time = (0.18 + distance * 0.000_14).min(0.46);
            let start = Instant::now();
            loop {
                let progress = start.elapsed().as_secs_f64() / time;
                if progress >= 1.0 {
                    break;
                }
                let share = ease_out(progress);
                let step = |from: i32, to: i32| from + (f64::from(to - from) * share).round() as i32;
                self.handle.slide_to(step(from.x, to.x), step(from.y, to.y));
                native::wait_for_next_frame();
                if let Ok(job) = jobs.try_recv() {
                    return Some(job);
                }
            }
        }
        self.handle.set_bounds(to);
        self.handle.raise();
        None
    }
}

/// An ordinary window has a frame and a place among the others; the mini one
/// is bare and stays on top, even when everything else is minimised.
fn set_ordinary(window: &WebviewWindow, ordinary: bool) -> tauri::Result<()> {
    window.set_always_on_top(!ordinary)?;
    window.set_decorations(ordinary)?;
    window.set_shadow(ordinary)?;
    window.set_resizable(ordinary)?;
    window.set_maximizable(ordinary)?;
    window.set_minimizable(ordinary)
}

/// The worker thread.
fn work(app: &AppHandle, jobs: &Receiver<Job>) {
    let mini = app.state::<MiniWindow>();
    let tell = |cue: Cue| {
        let _ = app.emit("mini-window", cue);
    };
    let mut is_held = false;
    let mut next = None;
    while let Some(job) = next.take().or_else(|| jobs.recv().ok()) {
        if !mini.is_mini() {
            is_held = false;
            if job == Job::Dropped {
                if let Some(window) = app.get_webview_window(WINDOW) {
                    mini.remember_full(&window);
                    mini.save();
                }
            }
            continue;
        }

        next = match job {
            Job::Lifted => {
                is_held = true;
                tell(Cue::Lifted);
                None
            }
            Job::Dropped => {
                is_held = false;
                let corner = mini.choose_place();
                let interruption = mini.slide(jobs);
                if interruption != Some(Job::Lifted) {
                    tell(Cue::Landed { corner });
                }
                interruption
            }
            _ if is_held => {
                // Carried over to a monitor with another scale.
                if let Some((_, areas)) = mini.target(None) {
                    mini.handle.clip(&areas);
                }
                None
            }
            Job::Settle => mini.slide(jobs),
            Job::Placed => {
                // The last step of a slide may have come after it was placed.
                if let Some((rect, _)) = mini.target(None) {
                    mini.handle.slide_to(rect.x, rect.y);
                }
                None
            }
            Job::ScreenChanged => match jobs.recv_timeout(CALM) {
                Ok(job) => Some(job),
                Err(RecvTimeoutError::Timeout) => Some(Job::Settle),
                Err(RecvTimeoutError::Disconnected) => None,
            },
        };

        if next.is_none() && !is_held {
            if let Some((rect, _)) = mini.target(None) {
                mini.lock().memory.seen = Some(rect);
            }
            mini.save();
        }
    }
}

/* ---- The rest of the app ------------------------------------------------- */

/// Starts in the corner where the mini window was left. The window is created
/// hidden (see tauri.conf.json), so it never shows up anywhere else.
pub fn init(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let window = app.get_webview_window(WINDOW).ok_or("the main window is missing")?;
    let file = app.path().app_config_dir().ok().map(|folder| folder.join(FILE_NAME));
    let memory: Memory = file
        .as_ref()
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    let seen = memory.seen;

    let (jobs, inbox) = channel();
    let handle = Handle::of(&window)?;
    handle.watch(jobs.clone());
    handle.set_square(true);
    app.manage(MiniWindow {
        handle,
        situation: Mutex::new(Situation { is_mini: true, memory }),
        jobs,
        file,
    });
    let mini = app.state::<MiniWindow>();
    mini.place(seen);
    mini.reveal(&window)?;

    let worker = app.handle().clone();
    std::thread::Builder::new()
        .name("mini-window".into())
        .spawn(move || work(&worker, &inbox))?;
    let events = window.clone();
    window.on_window_event(move |event| handle_event(&events, event));
    Ok(())
}

fn handle_event(window: &WebviewWindow, event: &WindowEvent) {
    let mini = window.state::<MiniWindow>();
    match event {
        WindowEvent::Resized(_) if window.is_minimized().unwrap_or(false) => {
            let _ = if mini.is_mini() { window.unminimize() } else { window.hide() };
        }
        // Another window may have just pushed itself to the front.
        WindowEvent::Focused(false) if mini.is_mini() => mini.handle.raise(),
        WindowEvent::CloseRequested { api, .. } => {
            let _ = window.hide();
            api.prevent_close();
        }
        _ => {}
    }
}

pub fn reveal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = app.state::<MiniWindow>().reveal(&window);
    }
}

pub fn toggle(app: &AppHandle) {
    match app.get_webview_window(WINDOW) {
        Some(window) if window.is_visible().unwrap_or(false) => {
            let _ = window.hide();
        }
        _ => reveal(app),
    }
}

pub fn quit(app: &AppHandle) {
    let mini = app.state::<MiniWindow>();
    if let (false, Some(window)) = (mini.is_mini(), app.get_webview_window(WINDOW)) {
        mini.remember_full(&window);
        mini.save();
    }
    app.exit(0);
}

/* ---- Commands of the web view -------------------------------------------- */

/// Shows a mini layout, or the full window for `None`.
#[tauri::command]
pub fn set_window_layout(
    window: WebviewWindow,
    state: State<'_, MiniWindow>,
    mini: Option<Mini>,
) -> Result<(), String> {
    match mini {
        Some(mini) => state.show_mini(&window, mini),
        None => state.show_full(&window),
    }
    .map_err(|error| error.to_string())
}

/// Lets the pointer carry the window until its button is released.
#[tauri::command]
pub fn drag_window(window: WebviewWindow) -> Result<(), String> {
    if native::is_pointer_pressed() {
        window.start_dragging().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn hide_window(window: WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    quit(&app);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_value, json, to_value};

    const SCREEN: Screen = Screen {
        area: Rect { x: 0, y: 0, width: 2560, height: 1392 },
        scale: 1.25,
    };

    /// What `miniLayout("pill", …)` in src/lib/miniWindow.ts sends.
    fn pill() -> Mini {
        from_value(json!({
            "width": 196, "height": 89,
            "areas": [
                { "x": 0, "y": 41, "width": 196, "height": 48 },
                { "x": 12, "y": 0, "width": 44, "height": 44 },
            ],
            "corner": "bottom-right", "snap": true, "gap": 8,
        }))
        .unwrap()
    }

    #[test]
    fn places_a_layout_of_the_web_view() {
        let memory = Memory { mini: pill(), ..Default::default() };
        let rect = memory.place_on(&SCREEN);
        assert_eq!(rect, Rect { x: 2305, y: 1270, width: 245, height: 112 });

        let areas = memory.mini.visible_areas(SCREEN.scale);
        assert_eq!(areas[0], Rect { x: 0, y: 51, width: 245, height: 61 });
        assert_eq!(areas[1], Rect { x: 15, y: 0, width: 55, height: 55 });
    }

    #[test]
    fn a_pin_counts_only_without_snapping() {
        let pin = Some(Pin { corner: Corner::TopLeft, x: 700, y: 300 });
        let free = Mini { snap: false, ..Mini::default() };
        let mut memory = Memory { mini: free, pin, ..Default::default() };
        assert_eq!(memory.place_on(&SCREEN), Rect { x: 700, y: 300, width: 450, height: 525 });

        memory.mini.snap = true;
        assert_eq!((memory.place_on(&SCREEN).x, memory.place_on(&SCREEN).y), (2110, 0));
    }

    #[test]
    fn the_first_full_window_fits_a_small_screen() {
        let area = Rect { x: 0, y: 0, width: 1280, height: 680 };
        let full = Full::first_on(&Screen { area, scale: 1.0 });
        assert_eq!((full.width, full.height), (1120.0, 612.0));
        assert_eq!((full.x, full.y), (80, 34));
    }

    #[test]
    fn a_damaged_or_older_file_falls_back_to_defaults() {
        let memory: Memory = serde_json::from_str("{}").unwrap();
        assert_eq!(memory.mini, Mini::default());
        let text = serde_json::to_string(&Memory { mini: pill(), ..Default::default() }).unwrap();
        assert_eq!(serde_json::from_str::<Memory>(&text).unwrap().mini, pill());
    }

    #[test]
    fn cues_have_the_shape_the_web_view_expects() {
        assert_eq!(to_value(Cue::Lifted).unwrap(), json!({ "kind": "lifted" }));
        assert_eq!(
            to_value(Cue::Landed { corner: Some(Corner::BottomLeft) }).unwrap(),
            json!({ "kind": "landed", "corner": "bottom-left" }),
        );
        assert_eq!(
            to_value(Cue::Landed { corner: None }).unwrap(),
            json!({ "kind": "landed", "corner": null }),
        );
    }
}
