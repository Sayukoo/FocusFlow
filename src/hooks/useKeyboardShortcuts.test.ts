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

  it("toggles repeat on Shift+R key presses", () => {
    const onToggleRepeat = vi.fn();
    const onToggleShuffle = vi.fn();

    renderHook(() => useKeyboardShortcuts({ onToggleRepeat, onToggleShuffle }));

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "R", shiftKey: true }));
    expect(onToggleRepeat).toHaveBeenCalledTimes(1);
    expect(onToggleShuffle).not.toHaveBeenCalled();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "r", shiftKey: true }));
    expect(onToggleRepeat).toHaveBeenCalledTimes(2);
    expect(onToggleShuffle).not.toHaveBeenCalled();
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

  it("does not close overlays when Escape is pressed inside an input", () => {
    // Regression: Escape used to run the global handler even while a text
    // field had focus, so pressing Escape to cancel an edit also closed the
    // settings dialog / hub and discarded every unsaved change.
    const onEscape = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onEscape }));

    const input = document.createElement("textarea");
    document.body.appendChild(input);

    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(onEscape).not.toHaveBeenCalled();

    // ...but Escape on the document (no focused field) still closes.
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(onEscape).toHaveBeenCalledTimes(1);

    document.body.removeChild(input);
  });

  it("does not trigger shortcuts on a select element", () => {
    const onTogglePlay = vi.fn();
    renderHook(() => useKeyboardShortcuts({ onTogglePlay }));

    const select = document.createElement("select");
    document.body.appendChild(select);
    select.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true }),
    );

    expect(onTogglePlay).not.toHaveBeenCalled();
    document.body.removeChild(select);
  });
});
