import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { isTauriRuntime } from "../lib/audio";
import type { MiniLayout, WindowView } from "../lib/miniWindow";
import { applyWindowLayout } from "../lib/window";

const FADE_OUT_MS = 90;
const FADE_IN_MS = 260;
/** Longest wait for the web view to notice its new size. */
const RESIZE_TIMEOUT_MS = 150;

interface MiniWindowOptions {
  /** What should be on screen. */
  view: WindowView;
  /** Null for the full window. Must keep its identity while nothing changes. */
  layout: MiniLayout | null;
  shellRef: RefObject<HTMLElement | null>;
  onError: (message: string) => void;
}

/**
 * Keeps the native window in step with the wanted view and returns the view to
 * draw, which lags a little behind: a change of size happens under a short
 * fade (out, resize, new layout, in), so a half-resized window never shows.
 */
export function useMiniWindow({
  view,
  layout,
  shellRef,
  onError,
}: MiniWindowOptions): WindowView {
  const [shown, setShown] = useState(view);
  const shownRef = useRef(shown);
  const runRef = useRef(0);
  const fadeRef = useRef<Animation | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    const run = (runRef.current += 1);
    const isStale = () => runRef.current !== run;
    const place = () =>
      applyWindowLayout(layout).catch((error: unknown) =>
        onErrorRef.current(error instanceof Error ? error.message : String(error)),
      );

    if (view === shownRef.current && !fadeRef.current) {
      void place();
      return;
    }
    void (async () => {
      const shell = shellRef.current;
      if (shell?.animate && !fadeRef.current) {
        fadeRef.current = shell.animate([{}, { opacity: 0 }], {
          duration: FADE_OUT_MS,
          fill: "forwards",
        });
        // A window that is not being drawn never gets to the end of a fade.
        await Promise.race([
          fadeRef.current.finished.catch(() => {}),
          new Promise((resolve) => window.setTimeout(resolve, 2 * FADE_OUT_MS)),
        ]);
      }
      if (isStale()) return;
      const resized = isTauriRuntime() ? waitForResize() : null;
      await place();
      await resized;
      if (isStale()) return;
      if (view === shownRef.current) reveal(shell, fadeRef, layout);
      shownRef.current = view;
      setShown(view);
    })();
  }, [layout, shellRef, view]);

  // The new layout is in the document but not painted yet.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  useLayoutEffect(() => {
    reveal(shellRef.current, fadeRef, layoutRef.current);
  }, [shellRef, shown]);

  return shown;
}

function waitForResize(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", done);
      resolve();
    };
    const timer = window.setTimeout(done, RESIZE_TIMEOUT_MS);
    window.addEventListener("resize", done);
  });
}

/** Undoes the fade: the shell grows out of the corner it is anchored to. */
function reveal(
  shell: HTMLElement | null,
  fadeRef: RefObject<Animation | null>,
  layout: MiniLayout | null,
): void {
  if (!shell || !fadeRef.current) return;
  fadeRef.current.cancel();
  fadeRef.current = null;
  const [vertical, horizontal] = layout?.corner.split("-") ?? ["center", "center"];
  shell.animate(
    [
      { opacity: 0, transform: "scale(0.94)", transformOrigin: `${horizontal} ${vertical}` },
      { transform: "none", transformOrigin: `${horizontal} ${vertical}` },
    ],
    { duration: FADE_IN_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
}
