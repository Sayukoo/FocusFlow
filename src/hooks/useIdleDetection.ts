import { useEffect, useState } from "react";

const IDLE_EVENTS = [
  "pointermove",
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
] as const;

/**
 * Returns true once the user has not interacted for `idleDelayMs`, or sooner,
 * `leaveDelayMs` after the pointer has left the window; any input resets it.
 * Used to fade the interface down to the timer.
 *
 * PERF: pointer moves arrive hundreds of times per second, so they only store
 * a timestamp. A single timer re-arms itself for whatever time is left.
 */
export function useIdleDetection(
  idleDelayMs = 10_000,
  leaveDelayMs = idleDelayMs,
): boolean {
  const [isIdle, setIsIdle] = useState(false);

  useEffect(() => {
    let idleAt = Date.now() + idleDelayMs;
    let idle = false;
    let timer: number | undefined;

    const check = () => {
      const remaining = idleAt - Date.now();
      if (remaining > 0) {
        timer = window.setTimeout(check, remaining);
        return;
      }
      idle = true;
      setIsIdle(true);
    };
    const handleInput = () => {
      idleAt = Date.now() + idleDelayMs;
      if (!idle) return;
      idle = false;
      setIsIdle(false);
      timer = window.setTimeout(check, idleDelayMs);
    };
    const handleLeave = () => {
      if (idle) return;
      idleAt = Date.now() + leaveDelayMs;
      window.clearTimeout(timer);
      timer = window.setTimeout(check, leaveDelayMs);
    };

    timer = window.setTimeout(check, idleDelayMs);
    for (const event of IDLE_EVENTS) {
      window.addEventListener(event, handleInput, { passive: true });
    }
    document.documentElement.addEventListener("pointerleave", handleLeave);
    return () => {
      window.clearTimeout(timer);
      for (const event of IDLE_EVENTS) {
        window.removeEventListener(event, handleInput);
      }
      document.documentElement.removeEventListener("pointerleave", handleLeave);
    };
  }, [idleDelayMs, leaveDelayMs]);

  return isIdle;
}
