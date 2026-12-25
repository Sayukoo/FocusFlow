import { useCallback, useEffect, useRef, useState } from "react";
import {
  addFocusTime,
  loadAnalyticsStore,
  recordCompletedSession,
  saveAnalyticsStore,
  type FocusAnalyticsStore,
} from "../lib/analytics";

/**
 * PERF: focus time is collected in memory and written out in batches. The UI
 * shows whole minutes, so persisting (and re-rendering) every second only
 * burned CPU and disk writes.
 */
const FLUSH_AFTER_SECONDS = 15;

export function useAnalyticsTracker() {
  const [analyticsStore, setAnalyticsStore] = useState<FocusAnalyticsStore>(() =>
    loadAnalyticsStore(),
  );
  const analyticsStoreRef = useRef<FocusAnalyticsStore>(analyticsStore);
  const lastTickRef = useRef<number | null>(null);
  const pendingSecondsRef = useRef(0);

  const commitAnalyticsStore = useCallback((next: FocusAnalyticsStore) => {
    analyticsStoreRef.current = next;
    setAnalyticsStore(next);
    saveAnalyticsStore(next);
  }, []);

  const flush = useCallback(() => {
    const seconds = pendingSecondsRef.current;
    if (seconds <= 0) return;
    pendingSecondsRef.current = 0;
    commitAnalyticsStore(addFocusTime(analyticsStoreRef.current, seconds));
  }, [commitAnalyticsStore]);

  const trackFocusTick = useCallback(
    (nowMs: number, isWorkPhase: boolean) => {
      if (!isWorkPhase) {
        lastTickRef.current = null;
        flush();
        return;
      }
      if (lastTickRef.current === null) {
        lastTickRef.current = nowMs;
        return;
      }
      const seconds = Math.floor((nowMs - lastTickRef.current) / 1000);
      if (seconds < 1) return;
      lastTickRef.current += seconds * 1000;
      pendingSecondsRef.current += seconds;
      if (pendingSecondsRef.current >= FLUSH_AFTER_SECONDS) flush();
    },
    [flush],
  );

  const resetAnalyticsTick = useCallback(() => {
    lastTickRef.current = null;
    flush();
  }, [flush]);

  const recordSessionCompletion = useCallback(() => {
    flush();
    commitAnalyticsStore(recordCompletedSession(analyticsStoreRef.current));
  }, [commitAnalyticsStore, flush]);

  // Never lose the last few seconds when the window is hidden or closed.
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [flush]);

  return {
    analyticsStore,
    trackFocusTick,
    resetAnalyticsTick,
    recordSessionCompletion,
  };
}
