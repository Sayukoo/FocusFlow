import { useEffect, type RefObject } from "react";
import { startWindowDrag } from "../lib/window";

/** Movement that turns a click into a drag, in pixels. */
const THRESHOLD = 4;

/** Places where a press means something else than moving the window. */
const FIXED = [
  "input",
  "textarea",
  "select",
  "[contenteditable=true]",
  "[draggable=true]",
  ".menu",
  ".sheet",
].join(",");

function isHandle(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  // Panels cover the whole mini window; their headers still move it.
  return target.closest(".sheet-header") !== null || target.closest(FIXED) === null;
}

/**
 * Lets the frameless mini window be moved from anywhere, buttons included: a
 * press that stays put is still a click.
 */
export function useWindowDrag(
  shellRef: RefObject<HTMLElement | null>,
  enabled: boolean,
): void {
  useEffect(() => {
    const shell = shellRef.current;
    if (!enabled || !shell) return;

    let start: { x: number; y: number } | null = null;
    const handleDown = (event: PointerEvent) => {
      start =
        event.button === 0 && isHandle(event.target)
          ? { x: event.screenX, y: event.screenY }
          : null;
    };
    const handleMove = (event: PointerEvent) => {
      if (!start) return;
      if (event.buttons === 0) {
        start = null;
        return;
      }
      const distance = Math.hypot(event.screenX - start.x, event.screenY - start.y);
      if (distance < THRESHOLD) return;
      start = null;
      startWindowDrag();
    };
    const handleEnd = () => {
      start = null;
    };

    shell.addEventListener("pointerdown", handleDown);
    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    return () => {
      shell.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
    };
  }, [enabled, shellRef]);
}
