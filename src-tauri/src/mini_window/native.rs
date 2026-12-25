//! What Windows is asked directly, because Tauri has no name for it.
//! Coordinates are physical pixels.

use super::geometry::Rect;
use super::Job;
use std::ffi::c_void;
use std::sync::mpsc::Sender;
use tauri::WebviewWindow;
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmFlush, DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DEFAULT,
    DWMWCP_DONOTROUND,
};
use windows::Win32::Graphics::Gdi::{
    CombineRgn, CreateRectRgn, DeleteObject, GetMonitorInfoW, MonitorFromRect,
    MonitorFromWindow, SetWindowRgn, MONITORINFO, MONITOR_DEFAULTTONEAREST, RGN_OR,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowRect, SetWindowPos, SystemParametersInfoW, HWND_TOPMOST,
    SPI_GETCLIENTAREAANIMATION, SPI_SETWORKAREA, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
    SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    WM_DISPLAYCHANGE, WM_DPICHANGED, WM_ENTERSIZEMOVE, WM_EXITSIZEMOVE, WM_SETTINGCHANGE,
};

const SUBCLASS_ID: usize = 0x466f_6375;

/// The room that a monitor has for windows.
pub struct Screen {
    pub area: Rect,
    /// Physical pixels per logical one.
    pub scale: f64,
}

/// The window, usable from any thread.
#[derive(Clone, Copy)]
pub struct Handle(isize);

impl Handle {
    pub fn of(window: &WebviewWindow) -> tauri::Result<Self> {
        Ok(Self(window.hwnd()?.0 as isize))
    }

    fn hwnd(self) -> HWND {
        HWND(self.0 as *mut c_void)
    }

    pub fn bounds(self) -> Option<Rect> {
        let mut rect = RECT::default();
        unsafe { GetWindowRect(self.hwnd(), &mut rect) }.ok()?;
        Some(from_native(rect))
    }

    /// The screen the window is on, or the one closest to a given place.
    pub fn screen(self, near: Option<Rect>) -> Option<Screen> {
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        let (mut dpi, mut dpi_y) = (96, 96);
        unsafe {
            let monitor = match near {
                Some(rect) => MonitorFromRect(&to_native(rect), MONITOR_DEFAULTTONEAREST),
                None => MonitorFromWindow(self.hwnd(), MONITOR_DEFAULTTONEAREST),
            };
            GetMonitorInfoW(monitor, &mut info).ok().ok()?;
            let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
        }
        Some(Screen {
            area: from_native(info.rcWork),
            scale: f64::from(dpi) / 96.0,
        })
    }

    pub fn set_bounds(self, rect: Rect) {
        let flags = SWP_NOZORDER | SWP_NOACTIVATE;
        unsafe {
            let _ = SetWindowPos(
                self.hwnd(),
                None,
                rect.x,
                rect.y,
                rect.width,
                rect.height,
                flags,
            );
        }
    }

    /// One step of a slide. Does not wait until the window has moved.
    pub fn slide_to(self, x: i32, y: i32) {
        let flags = SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS;
        unsafe {
            let _ = SetWindowPos(self.hwnd(), None, x, y, 0, 0, flags);
        }
    }

    /// Puts the window in front of the others that are always on top.
    pub fn raise(self) {
        let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS;
        unsafe {
            let _ = SetWindowPos(self.hwnd(), Some(HWND_TOPMOST), 0, 0, 0, 0, flags);
        }
    }

    /// Limits the window to some areas; clicks elsewhere reach what is below.
    /// No areas means the whole window.
    pub fn clip(self, areas: &[Rect]) {
        unsafe {
            let region = (!areas.is_empty()).then(|| {
                let whole = CreateRectRgn(0, 0, 0, 0);
                for area in areas {
                    let part = CreateRectRgn(
                        area.x,
                        area.y,
                        area.x + area.width,
                        area.y + area.height,
                    );
                    CombineRgn(Some(whole), Some(whole), Some(part), RGN_OR);
                    let _ = DeleteObject(part.into());
                }
                whole
            });
            // The window owns the region from here on.
            SetWindowRgn(self.hwnd(), region, true);
        }
    }

    /// Windows 11 rounds the corners of windows; the mini window has its own.
    pub fn set_square(self, square: bool) {
        let preference = if square { DWMWCP_DONOTROUND } else { DWMWCP_DEFAULT };
        unsafe {
            let _ = DwmSetWindowAttribute(
                self.hwnd(),
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &raw const preference as *const c_void,
                size_of_val(&preference) as u32,
            );
        }
    }

    /// Reports the pointer picking the window up and letting it go, and every
    /// change of the screen. Has to be called on the thread of the window.
    pub fn watch(self, jobs: Sender<Job>) {
        // Lives as long as the window, which is as long as the app.
        let jobs = Box::into_raw(Box::new(jobs));
        unsafe {
            let _ = SetWindowSubclass(self.hwnd(), Some(watch), SUBCLASS_ID, jobs as usize);
        }
    }
}

unsafe extern "system" fn watch(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    jobs: usize,
) -> LRESULT {
    let job = match message {
        WM_ENTERSIZEMOVE => Some(Job::Lifted),
        WM_EXITSIZEMOVE => Some(Job::Dropped),
        WM_DISPLAYCHANGE | WM_DPICHANGED => Some(Job::ScreenChanged),
        WM_SETTINGCHANGE if wparam.0 == SPI_SETWORKAREA.0 as usize => Some(Job::ScreenChanged),
        _ => None,
    };
    if let Some(job) = job {
        let _ = unsafe { &*(jobs as *const Sender<Job>) }.send(job);
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
}

/// False once the button is up again: Windows would then glue the window to
/// the pointer until the next click.
pub fn is_pointer_pressed() -> bool {
    // The buttons may be swapped, and this function does not know about it.
    [VK_LBUTTON, VK_RBUTTON]
        .into_iter()
        .any(|button| unsafe { GetAsyncKeyState(i32::from(button.0)) } < 0)
}

/// Whether the user wants to see animations at all.
pub fn are_animations_on() -> bool {
    let mut enabled = BOOL::from(true);
    unsafe {
        let _ = SystemParametersInfoW(
            SPI_GETCLIENTAREAANIMATION,
            0,
            Some(&raw mut enabled as *mut c_void),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        );
    }
    enabled.as_bool()
}

pub fn wait_for_next_frame() {
    if unsafe { DwmFlush() }.is_err() {
        std::thread::sleep(std::time::Duration::from_millis(8));
    }
}

fn from_native(rect: RECT) -> Rect {
    Rect {
        x: rect.left,
        y: rect.top,
        width: rect.right - rect.left,
        height: rect.bottom - rect.top,
    }
}

fn to_native(rect: Rect) -> RECT {
    RECT {
        left: rect.x,
        top: rect.y,
        right: rect.x + rect.width,
        bottom: rect.y + rect.height,
    }
}
