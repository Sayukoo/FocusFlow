import { useCallback, useEffect, useRef, useState } from "react";
import {
  addFocusTime,
  getLocalDateString,
  loadAnalyticsStore,
  recordCompletedSession,
  saveAnalyticsStore,
  type FocusAnalyticsStore,
} from "../lib/analytics";

export function useAnalyticsTracker() {
  const [analyticsStore, setAnalyticsStore] = useState<FocusAnalyticsStore>(() =>
    loadAnalyticsStore(),
  );
  const analyticsStoreRef = useRef<FocusAnalyticsStore>(analyticsStore);
  const lastAnalyticsTickRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    analyticsStoreRef.current = analyticsStore;
  }, [analyticsStore]);

  const commitAnalyticsStore = useCallback((next: FocusAnalyticsStore) => {
    analyticsStoreRef.current = next;
    setAnalyticsStore(next);
    // Debounce the persist: trackFocusTick fires ~1x/second and each write
    // serialised the entire history synchronously, which is a lot of main
    // thread work (and disk I/O) for a one-second granularity counter.
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      saveAnalyticsStore(analyticsStoreRef.current);
    }, 4_000);
  }, []);

  /**
   * Flush the pending write whenever the process might stop existing without
   * unmounting React. A Tauri window close destroys the webview outright, so
   * the unmount-only cleanup never ran and up to 4 seconds of focus time —
   * plus any session recorded in that window — was lost on EVERY exit.
   * `visibilitychange`/`pagehide` do fire in that path.
   */
  useEffect(() => {
    const flush = () => {
      if (saveTimerRef.current === null) return;
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      saveAnalyticsStore(analyticsStoreRef.current);
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  }, []);

  const trackFocusTick = useCallback(
    (nowMs: number, isWorkPhase: boolean) => {
      if (isWorkPhase) {
        if (lastAnalyticsTickRef.current !== null) {
          const diffSec = Math.floor(
            (nowMs - lastAnalyticsTickRef.current) / 1000,
          );
          if (diffSec >= 1) {
            const previousTickMs = lastAnalyticsTickRef.current;
            lastAnalyticsTickRef.current =
              nowMs - ((nowMs - previousTickMs) % 1000);
            commitAnalyticsStore(
              addFocusTime(
                analyticsStoreRef.current,
                diffSec,
                // Credit the day the interval STARTED on, not the day it was
                // written. Without this, a session running through midnight had
                // its pre-midnight seconds booked to the new day, so the
                // previous day's total was short and the new day's over-counted.
                getLocalDateString(new Date(previousTickMs)),
              ),
            );
          }
        } else {
          lastAnalyticsTickRef.current = nowMs;
        }
      } else {
        lastAnalyticsTickRef.current = null;
      }
    },
    [commitAnalyticsStore],
  );

  const resetAnalyticsTick = useCallback(() => {
    lastAnalyticsTickRef.current = null;
  }, []);

  const recordSessionCompletion = useCallback(() => {
    commitAnalyticsStore(recordCompletedSession(analyticsStoreRef.current));
  }, [commitAnalyticsStore]);

  return {
    analyticsStore,
    analyticsStoreRef,
    commitAnalyticsStore,
    trackFocusTick,
    resetAnalyticsTick,
    recordSessionCompletion,
  };
}
