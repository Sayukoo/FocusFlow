import { useEffect, useRef, useState } from "react";

const IDLE_EVENTS = [
  "pointermove",
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
] as const;

/**
 * Returns true once the user has not interacted for `idleDelayMs`.
 * Any pointer/keyboard/wheel/touch activity instantly resets to false.
 * Used by UI auto-dim to fade chrome down to the timer only.
 */
export function useIdleDetection(idleDelayMs = 10_000): boolean {
  const [isIdle, setIsIdle] = useState(false);
  const isIdleRef = useRef(false);

  useEffect(() => {
    let timer: number | undefined;
    let lastArmAt = 0;

    // `pointermove` fires up to ~120×/s, so re-arming the timeout on every
    // single event is allocator churn on the hottest event in the app. Coalesce
    // with a one-second floor instead.
    //
    // The floor must NOT be implemented as an early `if (!isIdleRef.current)
    // return`. That guard (present until now) meant the countdown could only
    // ever be restarted *after* the first idle: the timer armed at mount was
    // never re-armed by activity, so ~10 s after launch — while the user was
    // actively moving the mouse and clicking — the chrome faded out. The first
    // movement brought it back, and only from then on did it behave.
    const arm = () => {
      const now = Date.now();
      if (now - lastArmAt < 1_000) return;
      lastArmAt = now;
      isIdleRef.current = false;
      setIsIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        isIdleRef.current = true;
        setIsIdle(true);
      }, idleDelayMs);
    };

    isIdleRef.current = false;
    lastArmAt = Date.now();
    timer = window.setTimeout(() => {
      isIdleRef.current = true;
      setIsIdle(true);
    }, idleDelayMs);

    for (const event of IDLE_EVENTS) {
      window.addEventListener(event, arm, { passive: true });
    }

    return () => {
      window.clearTimeout(timer);
      for (const event of IDLE_EVENTS) {
        window.removeEventListener(event, arm);
      }
    };
  }, [idleDelayMs]);

  return isIdle;
}
