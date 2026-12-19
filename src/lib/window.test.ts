import { beforeEach, describe, expect, it, vi } from "vitest";

const isTauriRuntime = vi.fn(() => true);

vi.mock("./audio", () => ({
  isTauriRuntime: () => isTauriRuntime(),
}));

const setSize = vi.fn(async () => {});
const setPosition = vi.fn(async (_position: { x: number; y: number }) => {});
const setDecorations = vi.fn(async () => {});
const setResizable = vi.fn(async () => {});
const setShadow = vi.fn(async () => {});
const setAlwaysOnTop = vi.fn(async () => {});
const scaleFactor = vi.fn(async () => 1);
const outerSize = vi.fn(async () => ({ width: 1280, height: 800 }));
const outerPosition = vi.fn(async () => ({ x: 50, y: 60 }));
/** `null` = "the OS cannot tell us which monitor this window is on". */
const currentMonitor = vi.fn<() => Promise<unknown>>(async () => null);
const availableMonitors = vi.fn(async () => [
  { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 } },
]);

/**
 * Mirrors the REAL shape of `@tauri-apps/api/window`: `availableMonitors`,
 * `currentMonitor` and `primaryMonitor` are module-level FUNCTIONS, not members
 * of the window handle. The mock used to hang `availableMonitors` off the
 * instance, which hid the production crash ("Cannot read properties of
 * undefined (reading 'bind')") from every test.
 */
const windowHandle = {
  setSize,
  setPosition,
  setDecorations,
  setResizable,
  setShadow,
  setAlwaysOnTop,
  scaleFactor,
  outerSize,
  outerPosition,
};

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => windowHandle,
  availableMonitors: () => availableMonitors(),
  currentMonitor: () => currentMonitor(),
}));
vi.mock("@tauri-apps/api/dpi", () => ({
  LogicalSize: class {
    constructor(
      public width: number,
      public height: number,
    ) {}
  },
  PhysicalSize: class {
    constructor(
      public width: number,
      public height: number,
    ) {}
  },
  PhysicalPosition: class {
    constructor(
      public x: number,
      public y: number,
    ) {}
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => {}) }));

const {
  pinnedWindowPosition,
  readStoredWindowPin,
  restoreWindowPin,
  restoreStateIsVisible,
  setWindowPinned,
} = await import("./window");

beforeEach(() => {
  localStorage.clear();
  isTauriRuntime.mockReturnValue(true);
  for (const fn of [
    setSize,
    setPosition,
    setDecorations,
    setResizable,
    setShadow,
    setAlwaysOnTop,
    availableMonitors,
    outerSize,
    outerPosition,
    currentMonitor,
  ]) {
    fn.mockClear();
  }
  scaleFactor.mockResolvedValue(1);
  outerSize.mockResolvedValue({ width: 1280, height: 800 });
  outerPosition.mockResolvedValue({ x: 50, y: 60 });
  setSize.mockImplementation(async () => {});
  currentMonitor.mockResolvedValue(null);
  availableMonitors.mockResolvedValue([
    { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 } },
  ]);
});

describe("readStoredWindowPin", () => {
  it("reads the persisted preference", () => {
    expect(readStoredWindowPin()).toBe(false);
    localStorage.setItem("focusflow.window-pin", "true");
    expect(readStoredWindowPin()).toBe(true);
    localStorage.setItem("focusflow.window-pin", "false");
    expect(readStoredWindowPin()).toBe(false);
  });
});

describe("restoreWindowPin", () => {
  it("pins automatically, even after a previous session unpinned", async () => {
    // Pinning is the default: the app is a corner widget first, so every launch
    // must shrink the window and fly it to the top-right corner. Unpinning is a
    // session-only escape hatch (pin button / Escape), not a persisted mode.
    localStorage.setItem("focusflow.window-pin", "false");

    await expect(restoreWindowPin()).resolves.toBe(true);
    expect(setDecorations).toHaveBeenCalledWith(false);
    expect(setAlwaysOnTop).toHaveBeenCalledWith(true);
    // The flag is written up front so the first React render already picks the
    // pinned layout.
    expect(readStoredWindowPin()).toBe(true);
  });

  it("pins when there is no stored preference yet", async () => {
    await expect(restoreWindowPin()).resolves.toBe(true);
    expect(setSize).toHaveBeenCalledWith(
      expect.objectContaining({ width: 360, height: 420 }),
    );
  });

  it("re-applies the unpin when the user unpins while the restore is in flight", async () => {
    // `applyNativeWindowState` awaits several dynamic imports and ~8 IPC calls.
    // Without this, the startup restore would finish AFTER the user's unpin and
    // leave native geometry = mini, UI = unpinned: a chrome-less window with no
    // footer and no visible pin button.
    // The user hits the pin button (or Escape) while the restore is between its
    // native calls: the flag flips to "false" mid-flight.
    setSize.mockImplementation(async () => {
      localStorage.setItem("focusflow.window-pin", "false");
    });
    localStorage.setItem(
      "focusflow.window-restore",
      JSON.stringify({ x: 40, y: 50, width: 1280, height: 800 }),
    );

    await expect(restoreWindowPin()).resolves.toBe(false);

    // The full-size window was restored, and the always-on-top flag was cleared
    // last so it cannot be left stuck on.
    expect(setAlwaysOnTop).toHaveBeenLastCalledWith(false);
  });

  it("never pins outside the desktop shell", async () => {
    isTauriRuntime.mockReturnValue(false);

    await expect(restoreWindowPin()).resolves.toBe(false);
    expect(setDecorations).not.toHaveBeenCalled();
  });
});

describe("monitor enumeration", () => {
  it("enumerates monitors through the module function, never the window handle", async () => {
    // Regression: `availableMonitors` is a free function exported by
    // `@tauri-apps/api/window`, not a member of the window handle. Reading it
    // off the handle gave `undefined`, `.bind()` threw "Cannot read properties
    // of undefined (reading 'bind')", and BOTH pin and unpin died before making
    // a single native call — the window never shrank and never moved.
    // The mocked handle deliberately has no such member (see the mock above), so
    // this only passes via the module-level function.
    expect("availableMonitors" in windowHandle).toBe(false);

    await expect(restoreWindowPin()).resolves.toBe(true);
    expect(availableMonitors).toHaveBeenCalled();
  });

  it("unpins without throwing and restores the full-size geometry", async () => {
    localStorage.setItem("focusflow.window-pin", "true");
    localStorage.setItem(
      "focusflow.window-restore",
      JSON.stringify({ x: 40, y: 50, width: 1280, height: 800 }),
    );

    await expect(setWindowPinned(false)).resolves.toBeUndefined();

    expect(setDecorations).toHaveBeenCalledWith(true);
    expect(setResizable).toHaveBeenCalledWith(true);
    expect(setSize).toHaveBeenCalledWith(
      expect.objectContaining({ width: 1280, height: 800 }),
    );
    expect(setPosition).toHaveBeenCalledWith(
      expect.objectContaining({ x: 40, y: 50 }),
    );
    expect(setAlwaysOnTop).toHaveBeenLastCalledWith(false);
    expect(readStoredWindowPin()).toBe(false);
  });
});

describe("mini-window snapshot", () => {
  it("does not persist the mini size itself as the restore size on a scaled display", async () => {
    // Regression: `outerSize()` is PHYSICAL while the mini window is requested
    // as a LOGICAL size, so at 150% DPI (a 360x420 logical mini window is
    // 540x630 physical) the "already mini?" guard passed and the MINI size was
    // stored as the restore size. Unpinning then produced a 540x630 window.
    scaleFactor.mockResolvedValue(1.5);
    // The window is ALREADY the mini window (logical 360x420 -> 540x630).
    outerSize.mockResolvedValue({ width: 540, height: 630 });

    await expect(restoreWindowPin()).resolves.toBe(true);

    const stored = JSON.parse(
      localStorage.getItem("focusflow.window-restore") ?? "null",
    );
    // The fallback (a real, usable window size) was used, not 540x630.
    expect(stored).not.toBeNull();
    expect(stored.width).toBe(1120);
    expect(stored.height).toBe(760);
  });

  it("still snapshots a genuinely larger window on a scaled display", async () => {
    scaleFactor.mockResolvedValue(1.5);
    outerSize.mockResolvedValue({ width: 1920, height: 1200 });
    outerPosition.mockResolvedValue({ x: 10, y: 20 });

    await expect(restoreWindowPin()).resolves.toBe(true);

    expect(
      JSON.parse(localStorage.getItem("focusflow.window-restore") ?? "null"),
    ).toEqual({ x: 10, y: 20, width: 1920, height: 1200 });
  });
});

describe("pinnedWindowPosition", () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  const mini = { width: 360, height: 420 };

  it("lands the mini window in the top-right corner of the work area", () => {
    // Regression: the corner was computed from the position INSIDE the work
    // area, so a window parked at the work-area origin was nudged 1px further
    // off-screen instead of being flush to the corner.
    expect(pinnedWindowPosition(workArea, mini, 0)).toEqual({
      x: 1560,
      y: 0,
    });
  });

  it("keeps a margin so the window is not glued to the edge", () => {
    expect(pinnedWindowPosition(workArea, mini, 12)).toEqual({
      x: 1548,
      y: 12,
    });
  });

  it("respects a monitor that is not at the virtual-desktop origin", () => {
    expect(
      pinnedWindowPosition(
        { x: 1920, y: -300, width: 2560, height: 1400 },
        mini,
        10,
      ),
    ).toEqual({ x: 4110, y: -290 });
  });

  it("uses the requested (already DPI-scaled) physical size", () => {
    // 360x420 logical at 150% is 540x630 physical.
    expect(
      pinnedWindowPosition(workArea, { width: 540, height: 630 }, 12),
    ).toEqual({ x: 1368, y: 12 });
  });
});

describe("pin placement", () => {
  it("moves the mini window to the top-right corner instead of using the stale full-size width", async () => {
    // Regression: `outerSize()` was read right after `setSize()`, before Windows
    // had actually resized the window, so it still reported the FULL window
    // (1280x800) and x was `1920 - 1280 = 640` — the mini window popped up in
    // the middle of the screen. The corner must come from the known mini size.
    localStorage.setItem("focusflow.window-pin", "true");
    outerSize.mockResolvedValue({ width: 1280, height: 800 });
    outerPosition.mockResolvedValue({ x: 300, y: 200 });
    currentMonitor.mockResolvedValue({
      workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } },
    });

    await expect(restoreWindowPin()).resolves.toBe(true);

    expect(setSize).toHaveBeenCalledWith(
      expect.objectContaining({ width: 360, height: 420 }),
    );
    expect(setPosition).toHaveBeenCalledWith(
      expect.objectContaining({ x: 1548, y: 12 }),
    );
  });

  it("still lands in the corner when the monitor cannot be identified", async () => {
    // `currentMonitor()` returns null while the window is mid-resize; the
    // primary monitor from `availableMonitors()` is the fallback.
    localStorage.setItem("focusflow.window-pin", "true");
    currentMonitor.mockResolvedValue(null);

    await expect(restoreWindowPin()).resolves.toBe(true);

    expect(setPosition).toHaveBeenCalledWith(
      expect.objectContaining({ x: 1548, y: 12 }),
    );
  });

  it("scales the corner maths with the DPI factor", async () => {
    localStorage.setItem("focusflow.window-pin", "true");
    scaleFactor.mockResolvedValue(1.5);
    currentMonitor.mockResolvedValue({
      workArea: { position: { x: 0, y: 0 }, size: { width: 2880, height: 1560 } },
    });

    await expect(restoreWindowPin()).resolves.toBe(true);

    // 2880 - (360 * 1.5) - 12 = 2328, y = 0 + 12.
    expect(setPosition).toHaveBeenCalledWith(
      expect.objectContaining({ x: 2328, y: 12 }),
    );
  });

  it("corrects the position when the OS ignores the first move", async () => {
    localStorage.setItem("focusflow.window-pin", "true");
    outerPosition.mockResolvedValue({ x: 0, y: 0 });

    await expect(restoreWindowPin()).resolves.toBe(true);

    const cornerMoves = setPosition.mock.calls.filter(
      ([position]) => position.x === 1548 && position.y === 12,
    );
    // First move plus one corrective retry.
    expect(cornerMoves).toHaveLength(2);
  });
});

describe("restoreStateIsVisible", () => {
  const state = { x: 100, y: 100, width: 800, height: 600 };

  it("accepts a window fully inside a monitor", () => {
    expect(
      restoreStateIsVisible(state, [
        { x: 0, y: 0, width: 1920, height: 1080 },
      ]),
    ).toBe(true);
  });

  it("rejects a window entirely off the virtual desktop", () => {
    // Regression: positions were only validated for finiteness, so unpinning
    // after a monitor was unplugged stranded the window off-screen with no
    // taskbar entry to recover it through.
    expect(
      restoreStateIsVisible({ x: 4000, y: 2000, width: 800, height: 600 }, [
        { x: 0, y: 0, width: 1920, height: 1080 },
      ]),
    ).toBe(false);
  });

  it("accepts a window on a secondary monitor", () => {
    expect(
      restoreStateIsVisible(state, [
        { x: 0, y: 0, width: 1920, height: 1080 },
        { x: 1920, y: 0, width: 2560, height: 1440 },
      ]),
    ).toBe(true);
  });

  it("accepts a window that only partially overlaps a monitor", () => {
    expect(
      restoreStateIsVisible({ x: -400, y: 0, width: 800, height: 600 }, [
        { x: 0, y: 0, width: 1920, height: 1080 },
      ]),
    ).toBe(true);
  });

  it("is permissive when no monitor list is available", () => {
    expect(restoreStateIsVisible(state, [])).toBe(true);
  });
});
