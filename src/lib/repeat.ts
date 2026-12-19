const REPEAT_STORAGE_KEY = "focusflow.repeat";

/** Reads the persisted repeat preference (defaults to off). */
export function loadRepeatEnabled(): boolean {
  try {
    return localStorage.getItem(REPEAT_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/** Persists the repeat preference. Never throws. */
export function saveRepeatEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(REPEAT_STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // Storage can be unavailable in a restricted browser context.
  }
}
