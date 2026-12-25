import { useEffect, useLayoutEffect, useRef, useState } from "react";

const SHOW_DELAY_MS = 420;
/** Moving between neighbouring controls shows the next tip at once. */
const WARM_MS = 350;
/** Long enough to read; after that the tip would only cover the view. */
const VISIBLE_MS = 5_000;
const GAP = 8;
const MARGIN = 6;

interface Tip {
  text: string;
  shortcut: string | null;
  anchor: DOMRect;
}

/**
 * One tooltip for the whole app. Any element opts in with `data-tip="…"` and,
 * optionally, `data-tip-key="L"` to show its keyboard shortcut.
 *
 * PERF: a single set of delegated listeners instead of a stateful wrapper
 * around every button.
 */
export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let showTimer: number | undefined;
    let hideTimer: number | undefined;
    let current: HTMLElement | null = null;
    // Used or read already: stays quiet until the pointer has left it.
    let dismissed: HTMLElement | null = null;
    let hiddenAt = 0;

    const show = (element: HTMLElement) => {
      const text = element.dataset.tip;
      if (!text || !element.isConnected) return;
      setTip({
        text,
        shortcut: element.dataset.tipKey ?? null,
        anchor: element.getBoundingClientRect(),
      });
      hideTimer = window.setTimeout(dismiss, VISIBLE_MS);
    };
    const hide = () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      if (!current) return;
      current = null;
      hiddenAt = Date.now();
      setTip(null);
    };
    const dismiss = () => {
      dismissed = current ?? dismissed;
      hide();
    };
    const findTarget = (event: Event) =>
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-tip]")
        : null;

    const handleOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = findTarget(event);
      if (target === current && target !== null) return;
      if (target !== dismissed) dismissed = null;
      hide();
      if (!target || target === dismissed) return;
      current = target;
      showTimer = window.setTimeout(
        () => show(target),
        Date.now() - hiddenAt < WARM_MS ? 60 : SHOW_DELAY_MS,
      );
    };
    const handleFocus = (event: FocusEvent) => {
      const target = findTarget(event);
      if (!target || !target.matches(":focus-visible")) return;
      hide();
      current = target;
      showTimer = window.setTimeout(() => show(target), SHOW_DELAY_MS);
    };

    document.addEventListener("pointerover", handleOver, { passive: true });
    document.addEventListener("focusin", handleFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", dismiss, { passive: true });
    document.addEventListener("keydown", dismiss);
    document.documentElement.addEventListener("pointerleave", hide);
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      document.removeEventListener("pointerover", handleOver);
      document.removeEventListener("focusin", handleFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
      document.documentElement.removeEventListener("pointerleave", hide);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!bubble || !tip) return;
    const { width, height } = bubble.getBoundingClientRect();
    const { anchor } = tip;
    const centre = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.min(
      window.innerWidth - width - MARGIN,
      Math.max(MARGIN, centre),
    );
    const above = anchor.top - height - GAP;
    const top = above >= MARGIN ? above : anchor.bottom + GAP;
    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.top = `${Math.round(top)}px`;
  }, [tip]);

  if (!tip) return null;
  return (
    <div ref={bubbleRef} className="tooltip" role="tooltip">
      {tip.text}
      {tip.shortcut ? <kbd>{tip.shortcut}</kbd> : null}
    </div>
  );
}
