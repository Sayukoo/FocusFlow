import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playPhaseChime } from "../lib/phaseCues";
import { DEFAULT_TIMER_SETTINGS, type TimerSettings } from "../types";
import { useAudioLibrary } from "./useAudioLibrary";

vi.mock("../lib/phaseCues", () => ({ playPhaseChime: vi.fn(async () => 2) }));

afterEach(() => localStorage.clear());

describe("useAudioLibrary errors", () => {
  it("shows the newest one and lets every one be dismissed", async () => {
    const { result } = renderHook(() => useAudioLibrary());
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.error).toBeNull();

    // One source is the player, the other the library.
    act(() => result.current.onRemoteError("Nie da się odtworzyć"));
    expect(result.current.error).toBe("Nie da się odtworzyć");
    act(() => result.current.setError(null));
    expect(result.current.error).toBeNull();

    act(() => result.current.onRemoteError("Nie da się odtworzyć"));
    act(() => result.current.setError("Nie da się dodać"));
    expect(result.current.error).toBe("Nie da się dodać");
    act(() => result.current.setError(null));
    expect(result.current.error).toBeNull();
  });
});

describe("useAudioLibrary sessions", () => {
  afterEach(() => vi.useRealTimers());

  async function startedWith(settings: Partial<TimerSettings>) {
    const { result } = renderHook(() => useAudioLibrary());
    await waitFor(() => expect(result.current.ready).toBe(true));
    vi.useFakeTimers();
    vi.mocked(playPhaseChime).mockClear();
    act(() =>
      result.current.updateTimerSettings({ ...DEFAULT_TIMER_SETTINGS, ...settings }),
    );
    const [first, second] = result.current.tracks.filter(
      ({ source }) => source === "youtube",
    );
    const play = (id: string) => act(async () => result.current.selectTrack(id, true));
    const wait = (seconds: number) =>
      act(async () => void (await vi.advanceTimersByTimeAsync(seconds * 1000)));
    await play(first.id);
    return { result, second, play, wait };
  }
  const chimes = () => vi.mocked(playPhaseChime).mock.calls.map(([kind]) => kind);

  it("starts over when a track is picked after the countdown ended", async () => {
    const { result, second, play, wait } = await startedWith({
      kind: "timer",
      durationMinutes: 1,
      goal: "Napisać wstęp",
    });
    await wait(61);
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.elapsed.get()).toBe(60);

    await play(second.id);
    await wait(10);
    expect(result.current.isPlaying).toBe(true);
    expect(result.current.elapsed.get()).toBe(10);

    // The second session ends and counts like the first one.
    await wait(51);
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.analyticsSummary.todaySessions).toBe(2);
    expect(chimes()).toEqual(["work", "complete", "work", "complete"]);
  });

  it("chimes at the start, at a break and back at work", async () => {
    const { result, wait } = await startedWith({
      kind: "intervals",
      workDurationMinutes: 1,
      breakDurationMinutes: 1,
    });
    expect(chimes()).toEqual(["work"]);
    // The music makes room for the chime and then comes back.
    await wait(1);
    expect(result.current.duckingMultiplier).toBeLessThan(0.5);
    await wait(3);
    expect(result.current.duckingMultiplier).toBe(1);

    await wait(57);
    expect(chimes()).toEqual(["work", "break"]);
    await wait(60);
    expect(chimes()).toEqual(["work", "break", "work"]);
  });

  it("is silent when the sound is switched off", async () => {
    const { wait } = await startedWith({
      kind: "intervals",
      workDurationMinutes: 1,
      phaseSoundEnabled: false,
    });
    await wait(61);
    expect(chimes()).toEqual([]);
  });
});
