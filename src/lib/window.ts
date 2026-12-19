import { isTauriRuntime } from "./audio";

const WINDOW_PIN_KEY = "focusflow.window-pin";
const WINDOW_RESTORE_KEY = "focusflow.window-restore";
const MINI_WINDOW_WIDTH = 360;
const MINI_WINDOW_HEIGHT = 420;
/** Tolerance for "is this window meaningfully bigger than the mini window?". */
const MINI_WINDOW_SLACK = 40;
/**
 * Inset from the work-area edges when pinning.
 *
 * 0 glued the mini window flat against the corner, which read as an accident
 * rather than a deliberate parked widget.
 */
const MINI_WINDOW_MARGIN = 12;

interface RestorableWindowState {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface MonitorBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A monitor rectangle in physical pixels, normalised from Tauri's rect shape. */
type WorkArea = MonitorBounds;

/** Tauri hands out rects as `{ position, size }`, not as flat x/y/width/height. */
interface TauriRect {
  position: { x: number; y: number };
  size: { width: number; height: number };
}

/**
 * Structural view of Tauri's module-level `availableMonitors()`.
 *
 * `availableMonitors` is a free function exported by `@tauri-apps/api/window`,
 * NOT a method on the window handle — it is the only monitor call in this file
 * that is not `appWindow.something()`. Reaching for `appWindow.availableMonitors`
 * yields `undefined` and every pin/unpin then died on `.bind` with
 * "Cannot read properties of undefined".
 */
type MonitorEnumerator = () => Promise<
  {
    position: { x: number; y: number };
    size: { width: number; height: number };
    workArea?: TauriRect;
  }[]
>;

/** The mini window's physical size, derived from its logical size + DPI. */
function miniWindowPhysicalSize(scaleFactor: number): {
  width: number;
  height: number;
} {
  return {
    width: Math.round(MINI_WINDOW_WIDTH * scaleFactor),
    height: Math.round(MINI_WINDOW_HEIGHT * scaleFactor),
  };
}

/**
 * Where the pinned mini window has to land: the TOP-RIGHT corner of the
 * monitor work area (i.e. below a top taskbar, right of the screen edge).
 *
 * Pure, so the corner maths is unit-testable without a native window.
 */
export function pinnedWindowPosition(
  workArea: WorkArea,
  windowSize: { width: number; height: number },
  margin: number = MINI_WINDOW_MARGIN,
): { x: number; y: number } {
  return {
    x: Math.round(workArea.x + workArea.width - windowSize.width - margin),
    y: Math.round(workArea.y + margin),
  };
}

/**
 * The persisted pin preference, read SYNCHRONOUSLY.
 *
 * `restoreWindowPin` is async (it has to round-trip through the native shell),
 * so the first React render would otherwise guess. Reading the flag up front
 * makes the very first frame match the real window, in both directions: a user
 * who unpinned never sees the pinned layout flash, and a user who is pinned
 * never sees the full player.
 */
export function readStoredWindowPin(): boolean {
  try {
    return localStorage.getItem(WINDOW_PIN_KEY) === "true";
  } catch {
    return false;
  }
}

export async function setWindowPinned(pinned: boolean): Promise<void> {
  // The pin FLAG is persisted FIRST: the startup restore and `App.tsx`'s first
  // render both read it, so writing it after the ~8 IPC calls below left a window
  // where neither could tell which state was newest.
  try {
    localStorage.setItem(WINDOW_PIN_KEY, String(pinned));
  } catch {
    // Private mode — keep going, the native state is what matters.
  }
  if (isTauriRuntime()) {
    await applyNativeWindowState(pinned);
  }
  if (!pinned) {
    // The restore snapshot is the FULL-SIZE geometry `applyNativeWindowState`
    // just consumed, so it can only be dropped afterwards. Clearing it first
    // made unpin skip the resize entirely and strand the window at 360x420.
    try {
      localStorage.removeItem(WINDOW_RESTORE_KEY);
    } catch {
      // Private mode — the next pin re-snapshots the current geometry anyway.
    }
  }
}

/**
 * Parks the window in the pinned mini-window layout on startup.
 *
 * Pinning IS the default: the app is a corner widget first and a full player
 * second, so every launch has to shrink the window and fly it to the top-right
 * corner without the user touching anything. Unpinning (the pin button, Escape
 * or the mobile menu) lasts for the session only — the next launch parks it
 * again.
 */
export async function restoreWindowPin(): Promise<boolean> {
  if (!isTauriRuntime()) {
    // Outside the desktop shell there is no native window to pin. Returning
    // `true` put the UI into the pinned layout (which hides most header
    // controls and the whole footer) while the actual window stayed
    // full-size — a broken-looking UI in browser/dev mode.
    return false;
  }
  // Written before the native work so the very first React render can already
  // pick the pinned layout (see `readStoredWindowPin`).
  try {
    localStorage.setItem(WINDOW_PIN_KEY, "true");
  } catch {
    // Private mode — the native pin still applies.
  }
  try {
    await applyNativeWindowState(true);
    // Re-check: `applyNativeWindowState` awaits several dynamic imports and ~8
    // IPC calls, so the user can unpin (which writes `"false"` and restores the
    // full-size window) while the restore is still in flight. Returning `true`
    // here would leave native geometry = mini, localStorage = "false", UI =
    // unpinned — a chrome-less 360x420 window with no footer to escape through.
    if (!readStoredWindowPin()) {
      try {
        await applyNativeWindowState(false);
      } catch {
        // Nothing better to do; the next toggle repairs the geometry.
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Whether the window-pin feature can do anything in this runtime. */
export function isWindowPinAvailable(): boolean {
  return isTauriRuntime();
}

/**
 * Whether a stored restore state still lands on an attached monitor.
 *
 * `readRestoreWindowState` only checked that the numbers were finite, so a
 * position captured on a monitor that has since been unplugged (or before the
 * primary display changed) was applied verbatim — the un-pinned window ended
 * up outside the virtual desktop with no taskbar entry to reach it through.
 */
export function restoreStateIsVisible(
  state: RestorableWindowState,
  monitors: readonly MonitorBounds[],
): boolean {
  if (monitors.length === 0) return true; // Nothing to validate against.
  return monitors.some(
    (monitor) =>
      state.x < monitor.x + monitor.width &&
      state.x + state.width > monitor.x &&
      state.y < monitor.y + monitor.height &&
      state.y + state.height > monitor.y,
  );
}

async function applyNativeWindowState(pinned: boolean): Promise<void> {
  const [
    { availableMonitors, currentMonitor, getCurrentWindow },
    { LogicalSize, PhysicalPosition, PhysicalSize },
  ] = await Promise.all([
    import("@tauri-apps/api/window"),
    import("@tauri-apps/api/dpi"),
  ]);
  const appWindow = getCurrentWindow();

  if (!pinned) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("set_window_pinned", { pinned: false });
    } catch {
      // Ignore if native command unavailable
    }
    await appWindow.setAlwaysOnTop(false);
    await appWindow.setDecorations(true);
    await appWindow.setResizable(true);
    await appWindow.setShadow(true);
    const restoreState = readRestoreWindowState();
    if (!restoreState) return;

    // Size first, then position: applying the position of a still-mini window
    // would push it off the monitor before it has grown to fit.
    await appWindow.setSize(
      new PhysicalSize(restoreState.width, restoreState.height),
    );

    if (await isRestoreStateVisible(availableMonitors, restoreState)) {
      await appWindow.setPosition(
        new PhysicalPosition(restoreState.x, restoreState.y),
      );
    }
    await appWindow.setAlwaysOnTop(false);
    return;
  }

  const scaleFactor = await appWindow.scaleFactor();
  // `outerSize()` is PHYSICAL, while the mini window is requested as a LOGICAL
  // size, so every physical measurement below has to be scaled by the DPI
  // factor — at 150% a 360x420 logical mini window is 540x630 physical.
  const miniSize = miniWindowPhysicalSize(scaleFactor);

  if (!readRestoreWindowState()) {
    const [windowSize, windowPosition] = await Promise.all([
      appWindow.outerSize(),
      appWindow.outerPosition(),
    ]);
    // Guard double-click TOCTOU: only snapshot if the current window is
    // clearly larger than the mini window (otherwise we'd persist the mini
    // size and unpin would restore a tiny window).
    if (
      windowSize.width > miniSize.width + MINI_WINDOW_SLACK ||
      windowSize.height > miniSize.height + MINI_WINDOW_SLACK
    ) {
      writeRestoreWindowState({
        x: windowPosition.x,
        y: windowPosition.y,
        width: windowSize.width,
        height: windowSize.height,
      });
    } else {
      writeRestoreWindowState({
        x: 100,
        y: 100,
        width: 1120,
        height: 760,
      });
    }
  }

  await appWindow.setDecorations(false);
  await appWindow.setResizable(false);
  await appWindow.setShadow(false);
  await appWindow.setSize(new LogicalSize(MINI_WINDOW_WIDTH, MINI_WINDOW_HEIGHT));

  await moveWindowToPinnedCorner(
    appWindow,
    miniSize,
    availableMonitors,
    currentMonitor,
    PhysicalPosition,
  );

  await appWindow.setAlwaysOnTop(true);
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_window_pinned", { pinned: true });
  } catch {
    // Ignore if native command unavailable
  }
}

/**
 * Parks the window in the TOP-RIGHT corner of the monitor work area.
 *
 * The corner is computed from the mini window's KNOWN physical size, never from
 * `outerSize()`: right after `setSize()` the OS has usually not resized the
 * window yet, so `outerSize()` still reports the full-size window and the
 * resulting x was `workArea.width - fullWidth` — the mini window landed in the
 * middle of the screen instead of the corner. Because the size is known up
 * front the position is race-free, and a single verification pass repairs any
 * nudge Windows applies afterwards (DPI switch, snap, taskbar wake-up).
 */
async function moveWindowToPinnedCorner<TPosition>(
  appWindow: {
    setPosition: (position: TPosition) => Promise<void>;
    outerPosition: () => Promise<{ x: number; y: number }>;
  },
  miniSize: { width: number; height: number },
  availableMonitors: MonitorEnumerator,
  currentMonitor: () => Promise<{ workArea?: TauriRect } | null>,
  PositionCtor: new (x: number, y: number) => TPosition,
): Promise<void> {
  const workArea = await resolveWorkArea(availableMonitors, currentMonitor);
  if (!workArea) return;

  const { x, y } = pinnedWindowPosition(workArea, miniSize);
  await appWindow.setPosition(new PositionCtor(x, y));

  try {
    const applied = await appWindow.outerPosition();
    if (Math.abs(applied.x - x) > 1 || Math.abs(applied.y - y) > 1) {
      await appWindow.setPosition(new PositionCtor(x, y));
    }
  } catch {
    // Verification is best-effort; the first move already landed somewhere sane.
  }
}

/**
 * Work area of the monitor the window is on, falling back to the primary one.
 *
 * `currentMonitor()` returns null while the window is mid-resize on some setups,
 * and skipping the move entirely in that case left the mini window wherever it
 * happened to be.
 */
async function resolveWorkArea(
  availableMonitors: MonitorEnumerator,
  currentMonitor: () => Promise<{ workArea?: TauriRect } | null>,
): Promise<WorkArea | null> {
  try {
    const monitor = await currentMonitor();
    const workArea = monitor ? toWorkArea(monitor.workArea) : null;
    if (workArea) return workArea;
  } catch {
    // Fall through to the monitor list.
  }
  try {
    const primary = (await availableMonitors())[0];
    if (!primary) return null;
    // No `workArea` on the monitor means no taskbar/docks to dodge: the full
    // monitor bounds are the work area.
    return toWorkArea(primary.workArea) ?? {
      x: primary.position.x,
      y: primary.position.y,
      width: primary.size.width,
      height: primary.size.height,
    };
  } catch {
    return null;
  }
}

function toWorkArea(rect: TauriRect | undefined): WorkArea | null {
  const bounds = {
    x: rect?.position.x,
    y: rect?.position.y,
    width: rect?.size.width,
    height: rect?.size.height,
  };
  const values = Object.values(bounds);
  return values.every(
    (value) => typeof value === "number" && Number.isFinite(value),
  )
    ? (bounds as WorkArea)
    : null;
}

async function isRestoreStateVisible(
  availableMonitors: MonitorEnumerator,
  state: RestorableWindowState,
): Promise<boolean> {
  try {
    const monitors = await availableMonitors();
    return restoreStateIsVisible(
      state,
      monitors.map((monitor) => ({
        x: monitor.position.x,
        y: monitor.position.y,
        width: monitor.size.width,
        height: monitor.size.height,
      })),
    );
  } catch {
    // Cannot enumerate monitors; better to try restoring than to strand the
    // window at the mini size.
    return true;
  }
}

function readRestoreWindowState(): RestorableWindowState | null {
  try {
    const raw = localStorage.getItem(WINDOW_RESTORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RestorableWindowState>;
    if (
      typeof parsed.x !== "number" ||
      !Number.isFinite(parsed.x) ||
      typeof parsed.y !== "number" ||
      !Number.isFinite(parsed.y) ||
      typeof parsed.width !== "number" ||
      !Number.isFinite(parsed.width) ||
      parsed.width <= 0 ||
      typeof parsed.height !== "number" ||
      !Number.isFinite(parsed.height) ||
      parsed.height <= 0
    ) {
      return null;
    }
    return {
      x: parsed.x,
      y: parsed.y,
      width: parsed.width,
      height: parsed.height,
    };
  } catch {
    return null;
  }
}

function writeRestoreWindowState(state: RestorableWindowState): void {
  try {
    localStorage.setItem(WINDOW_RESTORE_KEY, JSON.stringify(state));
  } catch {
    // Private mode — restore simply won't survive reload.
  }
}
