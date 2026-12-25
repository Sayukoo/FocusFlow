import { disable, enable } from "@tauri-apps/plugin-autostart";
import { isTauriRuntime } from "./audio";

/** Only the finished app on Windows starts with the system. */
export function canAutostart(): boolean {
  return (
    import.meta.env.PROD &&
    isTauriRuntime() &&
    /Windows/i.test(navigator.userAgent)
  );
}

/**
 * Registers FocusFlow to start with Windows, or takes it off the list. Runs on
 * every launch too, because the portable file may have been moved meanwhile.
 */
export async function setAutostart(wanted: boolean): Promise<void> {
  if (!canAutostart()) return;
  try {
    await (wanted ? enable() : disable());
  } catch {
    // Nothing to take off, or a policy forbids it; the player works anyway.
  }
}
