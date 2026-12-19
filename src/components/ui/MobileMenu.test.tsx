import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  getLocalDateString,
  type FocusAnalyticsStore,
} from "../../lib/analytics";
import type { FocusAnalyticsSummary } from "../settings/ProfilePicker";

const analyticsRenders = vi.fn();

vi.mock("./menu/MobileMenuAnalytics", () => ({
  // A stand-in that records every render: the analytics rows are the most
  // expensive part of the sheet's tree, so this is the observable proxy for
  // "did the closed sheet re-render for no reason?".
  MobileMenuAnalytics: () => {
    analyticsRenders();
    return <div data-testid="analytics" />;
  },
}));

const { MobileMenu } = await import("./MobileMenu");

function makeStore(minutes: number): FocusAnalyticsStore {
  return {
    version: 1,
    history: {
      [getLocalDateString()]: {
        date: getLocalDateString(),
        focusTimeSeconds: minutes * 60,
        sessionsCount: 1,
      },
    },
  };
}

function makeSummary(minutes: number): FocusAnalyticsSummary {
  return {
    todaySummary: `${minutes} min`,
    streakDays: minutes % 7,
    todaySeconds: minutes * 60,
    todaySessions: 1,
  };
}

function renderSheet(open: boolean, minutes: number) {
  return (
    <MobileMenu
      open={open}
      profileLabel="Deep work"
      durationLabel="25m session"
      trackCount={3}
      favoritesOnly={false}
      volume={0.8}
      windowPinned={false}
      windowPinAvailable
      analyticsSummary={makeSummary(minutes)}
      analyticsStore={makeStore(minutes)}
      onClose={vi.fn()}
      onOpenTimer={vi.fn()}
      onOpenLibrary={vi.fn()}
      onOpenProfiles={vi.fn()}
      onSetFavoritesOnly={vi.fn()}
      onVolume={vi.fn()}
      onSetWindowPinned={vi.fn()}
    />
  );
}

/**
 * Regression cover for a render that ran once per second for nothing.
 *
 * The sheet is mounted permanently (AnimatePresence needs it) and is closed
 * almost all the time. `analyticsSummary` and `analyticsStore` are both
 * brand-new objects on every focus-timer tick, so the default `memo()` compare
 * re-rendered the whole framer-motion tree — analytics rows included — while it
 * was invisible.
 */
describe("MobileMenu memo behaviour", () => {
  it("skips re-rendering while closed when only analytics data changes", () => {
    analyticsRenders.mockClear();

    const { rerender } = render(renderSheet(false, 30));
    const afterMount = analyticsRenders.mock.calls.length;

    // A parent re-render carrying fresh analytics objects, exactly like the
    // one-second focus tick produces.
    rerender(renderSheet(false, 31));
    rerender(renderSheet(false, 32));

    expect(analyticsRenders.mock.calls.length).toBe(afterMount);
  });

  it("still re-renders with fresh analytics once it is open", () => {
    analyticsRenders.mockClear();

    const { rerender } = render(renderSheet(false, 30));
    const whileClosed = analyticsRenders.mock.calls.length;

    rerender(renderSheet(true, 31));

    // Opening must render the sheet content, analytics included.
    expect(analyticsRenders.mock.calls.length).toBeGreaterThan(whileClosed);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
