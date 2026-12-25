import { useEffect, useRef } from "react";

interface KeyboardShortcutsOptions {
  onTogglePlay?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onToggleLibrary?: () => void;
  onToggleTimer?: () => void;
  onToggleStats?: () => void;
  onToggleAmbient?: () => void;
  onToggleThoughts?: () => void;
  onToggleSettings?: () => void;
  onToggleShortcuts?: () => void;
  onToggleCompanion?: () => void;
  /** Full window or mini window. */
  onToggleWindow?: () => void;
  onCycleSize?: () => void;
  onNextCorner?: () => void;
  onSpeedUp?: () => void;
  onSpeedDown?: () => void;
  onToggleShuffle?: () => void;
  onEscape?: () => void;
  disabled?: boolean;
}

type ShortcutName = Exclude<keyof KeyboardShortcutsOptions, "disabled" | "onEscape">;

const SHORTCUTS: Record<string, ShortcutName> = {
  " ": "onTogglePlay",
  n: "onNext",
  arrowright: "onNext",
  p: "onPrevious",
  arrowleft: "onPrevious",
  l: "onToggleLibrary",
  t: "onToggleTimer",
  s: "onToggleStats",
  a: "onToggleAmbient",
  m: "onToggleThoughts",
  ",": "onToggleSettings",
  "?": "onToggleShortcuts",
  k: "onToggleCompanion",
  w: "onToggleWindow",
  z: "onCycleSize",
  c: "onNextCorner",
  "]": "onSpeedUp",
  "[": "onSpeedDown",
  r: "onToggleShuffle",
};

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select"))
  );
}

export function useKeyboardShortcuts({
  disabled = false,
  ...handlers
}: KeyboardShortcutsOptions): void {
  // PERF: a ref keeps the listener subscribed once although the handlers get
  // new identities on every render.
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (disabled) return;

    // Whether focus was last moved with Tab (as opposed to a click).
    let tabbing = false;
    const handlePointerDown = () => {
      tabbing = false;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") tabbing = true;
      // A field or panel that already used this key press owns it.
      if (event.defaultPrevented) return;

      if (event.key === "Escape") {
        if (!handlersRef.current.onEscape) return;
        event.preventDefault();
        handlersRef.current.onEscape();
        return;
      }

      // Leave system and browser combinations (Ctrl+R, Ctrl+P…) alone.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target)) return;

      const name = SHORTCUTS[event.key.toLowerCase()];
      const handler = name ? handlersRef.current[name] : undefined;
      if (!handler) return;

      const target = event.target;
      if (target instanceof Element) {
        // Space activates a control reached with Tab or inside a panel. After
        // a mouse click it stays what it is everywhere else: play/pause.
        if (
          event.key === " " &&
          target.closest("button, a") &&
          (tabbing || target.closest("[role=dialog]"))
        ) {
          return;
        }
        // Arrows move between tabs and radio buttons.
        if (
          event.key.startsWith("Arrow") &&
          target.closest("[role=tablist], [role=radiogroup], [role=dialog]")
        ) {
          return;
        }
      }

      event.preventDefault();
      handler();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [disabled]);
}
