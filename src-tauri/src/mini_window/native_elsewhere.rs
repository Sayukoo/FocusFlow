//! The counterpart of `native.rs` for systems other than Windows, as far as
//! Tauri goes: the window has its corner and stays on top, but it does not
//! slide there after a drag and catches clicks around the companion.

use super::geometry::Rect;
use super::Job;
use std::sync::mpsc::Sender;
use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow};

/// The room that a monitor has for windows.
pub struct Screen {
    pub area: Rect,
    /// Physical pixels per logical one.
    pub scale: f64,
}

pub struct Handle(WebviewWindow);

impl Handle {
    pub fn of(window: &WebviewWindow) -> tauri::Result<Self> {
        Ok(Self(window.clone()))
    }

    pub fn bounds(&self) -> Option<Rect> {
        let position = self.0.outer_position().ok()?;
        let size = self.0.outer_size().ok()?;
        Some(Rect {
            x: position.x,
            y: position.y,
            width: size.width as i32,
            height: size.height as i32,
        })
    }

    /// The screen the window is on, or the one closest to a given place.
    pub fn screen(&self, near: Option<Rect>) -> Option<Screen> {
        let monitor = near
            .and_then(|rect| {
                let (x, y) = (rect.x + rect.width / 2, rect.y + rect.height / 2);
                self.0.monitor_from_point(x.into(), y.into()).ok()?
            })
            .or_else(|| self.0.current_monitor().ok()?)
            .or_else(|| self.0.primary_monitor().ok()?)?;
        let area = monitor.work_area();
        Some(Screen {
            area: Rect {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width as i32,
                height: area.size.height as i32,
            },
            scale: monitor.scale_factor(),
        })
    }

    pub fn set_bounds(&self, rect: Rect) {
        let size = PhysicalSize::new(rect.width as u32, rect.height as u32);
        let _ = self.0.set_size(size);
        self.slide_to(rect.x, rect.y);
    }

    pub fn slide_to(&self, x: i32, y: i32) {
        let _ = self.0.set_position(PhysicalPosition::new(x, y));
    }

    pub fn raise(&self) {
        let _ = self.0.set_always_on_top(true);
    }

    pub fn clip(&self, _areas: &[Rect]) {}

    pub fn set_square(&self, _square: bool) {}

    pub fn watch(&self, _jobs: Sender<Job>) {}
}

pub fn is_pointer_pressed() -> bool {
    true
}

pub fn are_animations_on() -> bool {
    false
}

pub fn wait_for_next_frame() {
    std::thread::sleep(std::time::Duration::from_millis(16));
}
