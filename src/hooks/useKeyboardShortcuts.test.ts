import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";

describe("useKeyboardShortcuts", () => {
  it("triggers onSpeedUp and onSpeedDown on bracket key presses", () => {
    const onSpeedUp = vi.fn();
    const onSpeedDown = vi.fn();

    renderHook(() =>
      useKeyboardShortcuts({
        onSpeedUp,
        onSpeedDown,
      }),
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "]" }));
    expect(onSpeedUp).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "[" }));
    expect(onSpeedDown).toHaveBeenCalledTimes(1);
  });

  it("toggles shuffle on R key presses", () => {
    const onToggleShuffle = vi.fn();

    renderHook(() => useKeyboardShortcuts({ onToggleShuffle }));

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
    expect(onToggleShuffle).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "R" }));
    expect(onToggleShuffle).toHaveBeenCalledTimes(2);
  });

  it("moves and resizes the window from the keyboard", () => {
    const handlers = {
      onToggleWindow: vi.fn(),
      onCycleSize: vi.fn(),
      onNextCorner: vi.fn(),
      onToggleCompanion: vi.fn(),
    };
    renderHook(() => useKeyboardShortcuts(handlers));

    for (const key of ["w", "z", "c", "k"]) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    }
    for (const handler of Object.values(handlers)) {
      expect(handler).toHaveBeenCalledTimes(1);
    }
  });

  it("ignores hotkeys when typing in an input element", () => {
    const onSpeedUp = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onSpeedUp }));

    const input = document.createElement("input");
    document.body.appendChild(input);

    const event = new KeyboardEvent("keydown", { key: "]", bubbles: true });
    input.dispatchEvent(event);

    expect(onSpeedUp).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it("leaves system combinations and handled keys alone", () => {
    const onToggleShuffle = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onToggleShuffle }));

    for (const modifier of ["ctrlKey", "metaKey", "altKey"]) {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "r", [modifier]: true }),
      );
    }
    const handled = new KeyboardEvent("keydown", { key: "r", cancelable: true });
    handled.preventDefault();
    window.dispatchEvent(handled);
    expect(onToggleShuffle).not.toHaveBeenCalled();
  });

  it("lets Space activate a control only when it was reached with Tab", () => {
    const onTogglePlay = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onTogglePlay }));
    const button = document.createElement("button");
    document.body.appendChild(button);
    const press = (key: string) =>
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );

    press(" ");
    expect(onTogglePlay).toHaveBeenCalledTimes(1);

    press("Tab");
    press(" ");
    expect(onTogglePlay).toHaveBeenCalledTimes(1);

    button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    press(" ");
    expect(onTogglePlay).toHaveBeenCalledTimes(2);
    button.remove();
  });
});
