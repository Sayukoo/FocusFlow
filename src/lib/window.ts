import type { WindowCorner } from "../types";
import { isTauriRuntime } from "./audio";
import type { MiniLayout } from "./miniWindow";

/**
 * The native window. Placing it, keeping it on top and sliding it into a
 * corner is done in Rust (src-tauri/src/mini_window.rs); this is the thin
 * layer that asks for it. In a browser every call does nothing.
 */

async function invokeNative(
  command: string,
  args?: Record<string, unknown>,
): Promise<void> {
  if (!isTauriRuntime()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke(command, args);
}

/** Shrinks the window to a mini layout; `null` brings the full window back. */
export function applyWindowLayout(mini: MiniLayout | null): Promise<void> {
  return invokeNative("set_window_layout", { mini });
}

/** Hands the pointer over to Windows, which moves the window until release. */
export function startWindowDrag(): void {
  void invokeNative("drag_window").catch(() => {});
}

export function hideWindow(): void {
  void invokeNative("hide_window").catch(() => {});
}

export function quitApp(): void {
  void invokeNative("quit_app").catch(() => {});
}

export type WindowCue =
  | { kind: "lifted" }
  /** `corner` is null when the window may stay anywhere. */
  | { kind: "landed"; corner: WindowCorner | null };

/** Reports the window being picked up and put down again. */
export function onWindowCue(listener: (cue: WindowCue) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let stop: (() => void) | undefined;
  let cancelled = false;
  void (async () => {
    const { listen } = await import("@tauri-apps/api/event");
    const unlisten = await listen<WindowCue>("mini-window", ({ payload }) =>
      listener(payload),
    );
    if (cancelled) unlisten();
    else stop = unlisten;
  })();
  return () => {
    cancelled = true;
    stop?.();
  };
}

export type WindowMenuEntry =
  | "separator"
  | { label: string; checked?: boolean; onSelect: () => void }
  | { label: string; items: WindowMenuEntry[] };

let openMenu: { close: () => Promise<void> } | null = null;

/** A system menu at the pointer; unlike HTML it may reach outside the window. */
export async function popupWindowMenu(entries: WindowMenuEntry[]): Promise<void> {
  const { Menu } = await import("@tauri-apps/api/menu");
  type Item = NonNullable<
    NonNullable<Parameters<typeof Menu.new>[0]>["items"]
  >[number];
  const toItem = (entry: WindowMenuEntry): Item => {
    if (entry === "separator") return { item: "Separator" };
    if ("items" in entry) {
      return { text: entry.label, items: entry.items.map(toItem) } as Item;
    }
    const action = () => entry.onSelect();
    return entry.checked === undefined
      ? { text: entry.label, action }
      : { text: entry.label, checked: entry.checked, action };
  };
  const menu = await Menu.new({ items: entries.map(toItem) });
  // A chosen entry reports back after the menu is gone, so the native menu is
  // released only when the next one takes its place.
  void openMenu?.close().catch(() => {});
  openMenu = menu;
  await menu.popup();
}
