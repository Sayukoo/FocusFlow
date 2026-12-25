//! Arithmetic of window positions, in physical pixels. Nothing in here talks
//! to the system, so all of it is covered by tests.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl Rect {
    /// The same rectangle, moved so that it does not stick out of the area.
    pub fn clamped_into(self, area: Rect) -> Rect {
        let furthest_x = (area.x + area.width - self.width).max(area.x);
        let furthest_y = (area.y + area.height - self.height).max(area.y);
        Rect {
            x: self.x.clamp(area.x, furthest_x),
            y: self.y.clamp(area.y, furthest_y),
            ..self
        }
    }

    /// With a margin added on every side.
    pub fn grown(self, by: i32) -> Rect {
        Rect {
            x: self.x - by,
            y: self.y - by,
            width: self.width + 2 * by,
            height: self.height + 2 * by,
        }
    }

    pub fn centered_in(size: (i32, i32), area: Rect) -> Rect {
        Rect {
            x: area.x + (area.width - size.0) / 2,
            y: area.y + (area.height - size.1) / 2,
            width: size.0,
            height: size.1,
        }
    }

    pub fn distance_to(self, other: Rect) -> f64 {
        f64::from(self.x - other.x).hypot(f64::from(self.y - other.y))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Corner {
    TopLeft,
    TopRight,
    BottomRight,
    BottomLeft,
}

impl Corner {
    /// The corner of the area that the window is closest to.
    pub fn nearest(window: Rect, area: Rect) -> Self {
        let left = 2 * window.x + window.width < 2 * area.x + area.width;
        let top = 2 * window.y + window.height < 2 * area.y + area.height;
        match (top, left) {
            (true, true) => Self::TopLeft,
            (true, false) => Self::TopRight,
            (false, false) => Self::BottomRight,
            (false, true) => Self::BottomLeft,
        }
    }

    fn is_left(self) -> bool {
        matches!(self, Self::TopLeft | Self::BottomLeft)
    }

    fn is_top(self) -> bool {
        matches!(self, Self::TopLeft | Self::TopRight)
    }
}

/// A point of the screen that a corner of the window is fixed to, so the
/// window can change its size and still be in the same place.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pin {
    pub corner: Corner,
    pub x: i32,
    pub y: i32,
}

impl Pin {
    /// Fixes the window where it is, by the corner closest to the area's.
    pub fn of_window(window: Rect, area: Rect) -> Self {
        let corner = Corner::nearest(window, area);
        Self {
            corner,
            x: if corner.is_left() { window.x } else { window.x + window.width },
            y: if corner.is_top() { window.y } else { window.y + window.height },
        }
    }

    pub fn in_corner(corner: Corner, area: Rect, gap: i32) -> Self {
        Self {
            corner,
            x: if corner.is_left() { area.x + gap } else { area.x + area.width - gap },
            y: if corner.is_top() { area.y + gap } else { area.y + area.height - gap },
        }
    }

    /// A window of this size hanging on the pin.
    pub fn hang(self, (width, height): (i32, i32)) -> Rect {
        Rect {
            x: if self.corner.is_left() { self.x } else { self.x - width },
            y: if self.corner.is_top() { self.y } else { self.y - height },
            width,
            height,
        }
    }
}

/// Starts fast and arrives gently; takes and returns 0–1.
pub fn ease_out(progress: f64) -> f64 {
    1.0 - (1.0 - progress.clamp(0.0, 1.0)).powi(4)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A second monitor to the left of the main one, with a taskbar below.
    const AREA: Rect = Rect { x: -1920, y: 100, width: 1920, height: 1040 };
    const SIZE: (i32, i32) = (360, 420);

    fn window(x: i32, y: i32) -> Rect {
        Rect { x, y, width: SIZE.0, height: SIZE.1 }
    }

    #[test]
    fn hangs_in_every_corner_of_the_work_area() {
        let place = |corner, gap| {
            let rect = Pin::in_corner(corner, AREA, gap).hang(SIZE);
            (rect.x, rect.y)
        };
        assert_eq!(place(Corner::TopLeft, 0), (-1920, 100));
        assert_eq!(place(Corner::TopRight, 0), (-360, 100));
        assert_eq!(place(Corner::BottomRight, 0), (-360, 720));
        assert_eq!(place(Corner::BottomLeft, 0), (-1920, 720));
        assert_eq!(place(Corner::BottomRight, 12), (-372, 708));
        assert_eq!(place(Corner::TopLeft, 12), (-1908, 112));
    }

    #[test]
    fn finds_the_corner_the_window_was_dropped_near() {
        assert_eq!(Corner::nearest(window(-1500, 200), AREA), Corner::TopLeft);
        assert_eq!(Corner::nearest(window(-700, 200), AREA), Corner::TopRight);
        assert_eq!(Corner::nearest(window(-700, 700), AREA), Corner::BottomRight);
        assert_eq!(Corner::nearest(window(-1500, 700), AREA), Corner::BottomLeft);
    }

    #[test]
    fn a_pinned_corner_stays_put_when_the_size_changes() {
        let dropped = window(-700, 640);
        let pin = Pin::of_window(dropped, AREA);
        assert_eq!(pin.hang(SIZE), dropped);

        let pill = pin.hang((196, 48));
        assert_eq!(pill.x + pill.width, dropped.x + dropped.width);
        assert_eq!(pill.y + pill.height, dropped.y + dropped.height);
        assert_eq!(pin.hang(SIZE), dropped);
    }

    #[test]
    fn brings_a_lost_window_back_into_view() {
        assert_eq!(window(5_000, -900).clamped_into(AREA), window(-360, 100));
        assert_eq!(window(-1000, 300).clamped_into(AREA), window(-1000, 300));
        // Larger than the screen: at least the top left corner is visible.
        let huge = Rect { x: 0, y: 0, width: 4_000, height: 3_000 };
        assert_eq!((huge.clamped_into(AREA).x, huge.clamped_into(AREA).y), (-1920, 100));
    }

    #[test]
    fn eases_from_start_to_end() {
        assert_eq!(ease_out(-1.0), 0.0);
        assert_eq!(ease_out(2.0), 1.0);
        assert!(ease_out(0.5) > 0.9);
    }
}
