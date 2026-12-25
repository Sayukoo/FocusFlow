import { afterEach, describe, expect, it, vi } from "vitest";
import { miniLayout } from "./miniWindow";
import {
  applyWindowLayout,
  onWindowCue,
  popupWindowMenu,
  startWindowDrag,
  type WindowCue,
} from "./window";

const native = vi.hoisted(() => ({
  tauri: true,
  invoke: vi.fn(async () => undefined),
  listeners: new Set<(event: { payload: unknown }) => void>(),
  menus: [] as Array<{ items: unknown[]; popup: () => void; close: () => void }>,
}));

vi.mock("./audio", () => ({ isTauriRuntime: () => native.tauri }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: native.invoke }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_: string, listener: (event: { payload: unknown }) => void) => {
    native.listeners.add(listener);
    return () => native.listeners.delete(listener);
  },
}));
vi.mock("@tauri-apps/api/menu", () => ({
  Menu: {
    new: async ({ items }: { items: unknown[] }) => {
      const menu = { items, popup: vi.fn(async () => {}), close: vi.fn(async () => {}) };
      native.menus.push(menu);
      return menu;
    },
  },
}));

afterEach(() => {
  native.tauri = true;
  native.invoke.mockClear();
  native.menus.length = 0;
});

describe("native window", () => {
  it("passes the layout on, and null for the full window", async () => {
    const mini = miniLayout("small", {
      hasCompanion: true,
      corner: "bottom-left",
      snap: true,
      gap: true,
    });
    await applyWindowLayout(mini);
    expect(native.invoke).toHaveBeenLastCalledWith("set_window_layout", { mini });
    await applyWindowLayout(null);
    expect(native.invoke).toHaveBeenLastCalledWith("set_window_layout", {
      mini: null,
    });
  });

  it("does nothing in a browser", async () => {
    native.tauri = false;
    await applyWindowLayout(null);
    startWindowDrag();
    onWindowCue(() => {})();
    await Promise.resolve();
    expect(native.invoke).not.toHaveBeenCalled();
    expect(native.listeners.size).toBe(0);
  });

  it("reports cues until it is told to stop", async () => {
    const cues: WindowCue[] = [];
    const stop = onWindowCue((cue) => cues.push(cue));
    await vi.waitFor(() => expect(native.listeners.size).toBe(1));
    for (const listener of native.listeners) {
      listener({ payload: { kind: "landed", corner: "top-left" } });
    }
    expect(cues).toEqual([{ kind: "landed", corner: "top-left" }]);
    stop();
    expect(native.listeners.size).toBe(0);
  });

  it("releases a menu only when the next one opens", async () => {
    await popupWindowMenu([
      { label: "Start", onSelect: () => {} },
      "separator",
      { label: "Rozmiar", items: [{ label: "Małe", checked: true, onSelect: () => {} }] },
    ]);
    const [first] = native.menus;
    expect(first.items).toMatchObject([
      { text: "Start" },
      { item: "Separator" },
      { text: "Rozmiar", items: [{ text: "Małe", checked: true }] },
    ]);
    expect(first.popup).toHaveBeenCalledOnce();
    expect(first.close).not.toHaveBeenCalled();
    await popupWindowMenu([]);
    expect(first.close).toHaveBeenCalledOnce();
  });
});
