import { act } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIdleDetection } from "./useIdleDetection";

describe("useIdleDetection", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("becomes idle after the delay without input", () => {
    const { result } = renderHook(() => useIdleDetection(10_000));
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe(true);
  });

  it("resets to active on user input", () => {
    const { result } = renderHook(() => useIdleDetection(10_000));

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe(true);

    act(() => {
      window.dispatchEvent(new Event("pointermove"));
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(9_000);
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(true);
  });

  it("resets on keyboard and wheel input too", () => {
    const { result } = renderHook(() => useIdleDetection(5_000));

    for (const event of ["keydown", "wheel", "pointerdown"]) {
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(result.current).toBe(true);

      act(() => {
        window.dispatchEvent(new Event(event));
      });
      expect(result.current).toBe(false);
    }
  });

  it("stays active while the user keeps interacting BEFORE the first idle", () => {
    // Regression: `arm` short-circuited on `if (!isIdleRef.current) return`, so
    // the timeout armed at mount was never restarted by activity. Ten seconds
    // after launch — mid-click, mid-mouse-move — the chrome faded out anyway,
    // and only the movement that followed brought it back.
    const { result } = renderHook(() => useIdleDetection(10_000));

    // Simulate a user moving the mouse continuously for 30 seconds: 120
    // pointermove events per second, each one second past the throttle floor.
    for (let second = 0; second < 30; second += 1) {
      act(() => {
        vi.advanceTimersByTime(1_000);
        window.dispatchEvent(new Event("pointermove"));
      });
      expect(result.current, `after ${second + 1}s of activity`).toBe(false);
    }
  });

  it("coalesces the pointermove stream without letting the countdown expire", () => {
    // The anti-churn floor: 120 events inside one second must cost one
    // re-arm, not 120 — but the countdown must still be pushed out.
    const { result } = renderHook(() => useIdleDetection(10_000));

    act(() => {
      vi.advanceTimersByTime(9_000);
      for (let i = 0; i < 120; i += 1) {
        window.dispatchEvent(new Event("pointermove"));
      }
    });
    // The burst restarted the countdown at t = 9s, so 1s later it has not
    // expired yet.
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current).toBe(false);

    // ...and with no further input it does eventually fire.
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current).toBe(true);
  });
});
