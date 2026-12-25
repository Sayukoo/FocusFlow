import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { createSignal } from "../../lib/signal";
import { DEFAULT_TIMER_SETTINGS, type TimerSettings } from "../../types";
import { MiniPlayer } from "./MiniPlayer";

const settings: TimerSettings = {
  ...DEFAULT_TIMER_SETTINGS,
  kind: "intervals",
  workDurationMinutes: 25,
  breakDurationMinutes: 5,
};

function createProps(
  patch: Partial<ComponentProps<typeof MiniPlayer>> = {},
): ComponentProps<typeof MiniPlayer> {
  return {
    size: "small",
    elapsed: createSignal(0),
    settings,
    phase: "work",
    isPlaying: false,
    note: "Skończyć rozdział",
    onTogglePlay: vi.fn(),
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onGrow: vi.fn(),
    onShrink: vi.fn(),
    ...patch,
  };
}

afterEach(() => vi.useRealTimers());

describe("MiniPlayer", () => {
  it("shows the clock and the goal, and steps through the sizes", () => {
    const props = createProps();
    render(<MiniPlayer {...props} />);

    const clock = screen.getByRole("timer", { name: "Skupienie: 25:00" });
    expect(screen.getByText("Skończyć rozdział")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(props.onTogglePlay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(props.onPrevious).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Zmniejsz okienko" }));
    expect(props.onShrink).toHaveBeenCalledTimes(1);
    fireEvent.doubleClick(clock);
    expect(props.onGrow).toHaveBeenCalledTimes(1);
  });

  it("fills the pill with light and follows the clock", () => {
    const elapsed = createSignal(0);
    const { container } = render(
      <MiniPlayer {...createProps({ size: "pill", elapsed, isPlaying: true })} />,
    );
    const light = container.querySelector<HTMLElement>(".pill-light")!;
    expect(light.style.transform).toBe("translateX(-100.00%)");

    act(() => elapsed.set(300));
    expect(screen.getByRole("timer")).toHaveTextContent("20:00");
    const shift = Number(/-([\d.]+)%/.exec(light.style.transform)![1]);
    expect(shift).toBeLessThan(100);
    expect(screen.getByRole("button", { name: "Pause" })).toBeVisible();
  });

  it("names a new phase on the pill for a moment", () => {
    vi.useFakeTimers();
    const props = createProps({ size: "pill" });
    const { rerender } = render(<MiniPlayer {...props} />);
    expect(screen.getByRole("timer")).toHaveTextContent("25:00");

    rerender(<MiniPlayer {...props} phase="break" />);
    expect(screen.getByRole("timer")).toHaveTextContent("Przerwa");
    act(() => vi.advanceTimersByTime(4_100));
    expect(screen.getByRole("timer")).not.toHaveTextContent("Przerwa");
  });
});
