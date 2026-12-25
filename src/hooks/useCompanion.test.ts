import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MiniGoal } from "../types";
import { useCompanion } from "./useCompanion";

type Options = Parameters<typeof useCompanion>[0];

const OPTIONS: Options = {
  kind: "cat",
  talks: true,
  occasion: null,
  isPlaying: false,
  phase: "work",
  miniGoals: [],
  dailyGoalReached: false,
  eggHidden: false,
  starWaiting: false,
};

const goals = (...done: boolean[]): MiniGoal[] =>
  done.map((completed, index) => ({ id: `g${index}`, text: "Krok", completed }));

function setup(patch: Partial<Options> = {}) {
  let options = { ...OPTIONS, ...patch };
  const hook = renderHook((props: Options) => useCompanion(props), {
    initialProps: options,
  });
  return {
    life: () => hook.result.current,
    change: (next: Partial<Options>) => {
      options = { ...options, ...next };
      hook.rerender(options);
    },
    wait: (ms: number) => act(() => vi.advanceTimersByTime(ms)),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-18T14:05:00"));
});
afterEach(() => vi.useRealTimers());

describe("useCompanion", () => {
  it("greets, then falls silent", () => {
    const { life, wait } = setup();
    expect(life().line).toBeNull();
    wait(1_300);
    expect(life().line).toEqual(expect.any(String));
    wait(10_000);
    expect(life().line).toBeNull();
  });

  it("says nothing when it was asked to be quiet, but still reacts", () => {
    const { life, wait } = setup({ talks: false });
    wait(2_000);
    act(() => life().pet());
    expect(life().reaction).toBe("petted");
    wait(1_000);
    expect(life().line).toBeNull();
  });

  it("gets dizzy from too much petting and recovers", () => {
    const { life, wait } = setup();
    for (let stroke = 0; stroke < 9; stroke += 1) {
      act(() => life().pet());
      wait(100);
    }
    expect(life().reaction).toBe("dizzy");
    act(() => life().pet());
    expect(life().reaction).toBe("dizzy");
    wait(2_300);
    expect(life().reaction).toBeNull();
    act(() => life().pet());
    expect(life().reaction).toBe("petted");
  });

  it("falls asleep in a long silence and wakes up when stroked", () => {
    const { life, wait } = setup();
    wait(91_000);
    expect(life().mood).toBe("asleep");
    act(() => life().pet());
    expect(life().mood).not.toBe("asleep");
    expect(life().line).toEqual(expect.any(String));
  });

  it("follows the session", () => {
    const { life, change, wait } = setup({ isPlaying: true });
    expect(life().mood).toBe("focus");
    wait(91_000);
    expect(life().mood).toBe("focus");
    change({ phase: "break" });
    expect(life().mood).toBe("rest");
    expect(life().reaction).toBe("cheer");
    expect(life().line).toEqual(expect.any(String));
  });

  it("celebrates a finished list and the daily goal", () => {
    const { life, change } = setup({ miniGoals: goals(false, false) });
    change({ miniGoals: goals(true, false) });
    expect(life().reaction).toBe("cheer");
    expect(life().celebrations).toBe(0);
    change({ miniGoals: goals(true, true) });
    expect(life().celebrations).toBe(1);
    // Removing or adding a step is no achievement.
    change({ miniGoals: goals(true) });
    expect(life().celebrations).toBe(1);
    change({ dailyGoalReached: true });
    expect(life().celebrations).toBe(2);
  });

  it("points at things that wait to be found, once", () => {
    const { life, wait } = setup({ starWaiting: true });
    wait(10_000);
    expect(life().line).toBeNull();
    wait(10_500);
    expect(life().line).toEqual(expect.any(String));
    wait(15_000);
    expect(life().line).toBeNull();
    wait(10_000);
    expect(life().line).toBeNull();
  });
});
