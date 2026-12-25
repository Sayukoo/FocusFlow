import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTodayStats } from "../lib/analytics";
import { useAnalyticsTracker } from "./useAnalyticsTracker";

function tickSeconds(
  hook: { current: ReturnType<typeof useAnalyticsTracker> },
  seconds: number,
) {
  act(() => {
    for (let ms = 0; ms <= seconds * 1000; ms += 500) {
      hook.current.trackFocusTick(ms, true);
    }
  });
}

describe("useAnalyticsTracker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("writes focus time in batches instead of every second", () => {
    const { result } = renderHook(() => useAnalyticsTracker());
    const setItem = vi.spyOn(localStorage, "setItem");

    tickSeconds(result, 14);
    expect(setItem).not.toHaveBeenCalled();

    act(() => result.current.resetAnalyticsTick());
    expect(getTodayStats(result.current.analyticsStore).focusTimeSeconds).toBe(14);
    expect(setItem).toHaveBeenCalled();
  });

  it("saves pending time when the page is hidden", () => {
    const { result } = renderHook(() => useAnalyticsTracker());

    tickSeconds(result, 9);
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    expect(getTodayStats(result.current.analyticsStore).focusTimeSeconds).toBe(9);
  });

  it("counts the pending time before a completed session", () => {
    const { result } = renderHook(() => useAnalyticsTracker());

    tickSeconds(result, 5);
    act(() => result.current.recordSessionCompletion());

    expect(getTodayStats(result.current.analyticsStore)).toEqual({
      focusTimeSeconds: 5,
      sessionsCount: 1,
    });
  });
});
