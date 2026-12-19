import { isTauriRuntime } from "./audio";

export interface RunningApp {
  processName: string;
  windowTitle: string;
}

// Minimizing other windows felt like a random flicker rather than a
// deliberate block, so enforcement is disabled for now while the UX is
// rethought. Flip this back to true to re-enable minimizing.
//
// While this is false the whole feature is inert: `startAppLock` returns
// immediately. Its settings panel (`components/settings/timer/AppLockSection`)
// was removed for the same reason — it rendered a toggle, a live process list
// and a cap note for something that could not happen. `appLockEnabled` /
// `allowedApps` remain in `TimerSettings` so an existing user's stored values
// are not lost; re-enabling is a matter of flipping this flag and restoring
// the panel.
const ENFORCEMENT_ENABLED = false;

export async function listRunningApps(): Promise<RunningApp[]> {
  if (!isTauriRuntime()) return [];
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<RunningApp[]>("list_running_apps");
  } catch {
    return [];
  }
}

export async function startAppLock(allowed: string[]): Promise<void> {
  if (!ENFORCEMENT_ENABLED || !isTauriRuntime()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("start_app_lock", { allowed });
  } catch {
    // Unsupported platform or native IPC unreachable; ignore.
  }
}

export async function stopAppLock(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("stop_app_lock");
  } catch {
    // Ignore native IPC errors gracefully.
  }
}
