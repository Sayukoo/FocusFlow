import { useEffect, useRef } from "react";
import { isTextEntryTarget, shouldIgnoreEscape } from "../lib/dom";

interface KeyboardShortcutsOptions {
  onTogglePlay?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onToggleLibrary?: () => void;
  onToggleTimer?: () => void;
  onToggleProfile?: () => void;
  onToggleShortcuts?: () => void;
  onSpeedUp?: () => void;
  onSpeedDown?: () => void;
  onToggleShuffle?: () => void;
  onToggleRepeat?: () => void;
  onEscape?: () => void;
  disabled?: boolean;
}

export function useKeyboardShortcuts({
  onTogglePlay,
  onNext,
  onPrevious,
  onToggleLibrary,
  onToggleTimer,
  onToggleProfile,
  onToggleShortcuts,
  onSpeedUp,
  onSpeedDown,
  onToggleShuffle,
  onToggleRepeat,
  onEscape,
  disabled = false,
}: KeyboardShortcutsOptions): void {
  // PERF: handlers get fresh identities on every parent render (the timer
  // re-renders once per second). Keeping them in a ref lets the keydown
  // listener subscribe exactly once instead of churning every tick.
  // The ref is synced in an effect, not during render: a render React may
  // discard (StrictMode double-invoke, interrupted transitions) would
  // otherwise install handlers closing over abandoned props.
  const handlersRef = useRef({
    onTogglePlay,
    onNext,
    onPrevious,
    onToggleLibrary,
    onToggleTimer,
    onToggleProfile,
    onToggleShortcuts,
    onSpeedUp,
    onSpeedDown,
    onToggleShuffle,
  onToggleRepeat,
    onEscape,
  });

  useEffect(() => {
    handlersRef.current = {
      onTogglePlay,
      onNext,
      onPrevious,
      onToggleLibrary,
      onToggleTimer,
      onToggleProfile,
      onToggleShortcuts,
      onSpeedUp,
      onSpeedDown,
      onToggleShuffle,
  onToggleRepeat,
      onEscape,
    };
  });

  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const {
        onTogglePlay,
        onNext,
        onPrevious,
        onToggleLibrary,
        onToggleTimer,
        onToggleProfile,
        onToggleShortcuts,
        onSpeedUp,
        onSpeedDown,
        onToggleShuffle,
  onToggleRepeat,
        onEscape,
      } = handlersRef.current;
      const target = event.target as HTMLElement | null;
      const isInput = isTextEntryTarget(target);

      // Escape is handled BEFORE the input guard on purpose: the focused
      // field usually swallows it (stopPropagation) to cancel an edit, and
      // only when it does not should the global handler close the topmost
      // layer. Without this, pressing Escape inside a text field both
      // cancelled the edit and closed the whole settings panel.
      if (event.key === "Escape") {
        if (shouldIgnoreEscape(event)) return;
        if (onEscape) {
          event.preventDefault();
          onEscape();
        }
        return;
      }

      // Never steal plain letter/number shortcuts from a focused field.
      if (isInput) return;

      if (event.key === " " || event.code === "Space") {
        if (onTogglePlay) {
          event.preventDefault();
          onTogglePlay();
        }
      } else if (event.key === "?" || (event.shiftKey && event.key === "/")) {
        if (onToggleShortcuts) {
          event.preventDefault();
          onToggleShortcuts();
        }
      } else if (event.key === "l" || event.key === "L") {
        if (onToggleLibrary) {
          event.preventDefault();
          onToggleLibrary();
        }
      } else if (event.key === "t" || event.key === "T") {
        if (onToggleTimer) {
          event.preventDefault();
          onToggleTimer();
        }
      } else if (event.key === "s" || event.key === "S") {
        if (onToggleProfile) {
          event.preventDefault();
          onToggleProfile();
        }
      } else if (event.key === "n" || event.key === "N" || event.key === "ArrowRight") {
        if (onNext && !event.shiftKey && !event.ctrlKey) {
          event.preventDefault();
          onNext();
        }
      } else if (event.key === "p" || event.key === "P" || event.key === "ArrowLeft") {
        if (onPrevious && !event.shiftKey && !event.ctrlKey) {
          event.preventDefault();
          onPrevious();
        }
      } else if (event.key === "r" || event.key === "R") {
        if (!event.ctrlKey && !event.metaKey) {
          if (event.shiftKey) {
            if (onToggleRepeat) {
              event.preventDefault();
              onToggleRepeat();
            }
          } else if (onToggleShuffle) {
            event.preventDefault();
            onToggleShuffle();
          }
        }
      } else if (event.key === "]") {
        if (onSpeedUp) {
          event.preventDefault();
          onSpeedUp();
        }
      } else if (event.key === "[") {
        if (onSpeedDown) {
          event.preventDefault();
          onSpeedDown();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled]);
}
