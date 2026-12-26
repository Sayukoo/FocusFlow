import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chimeSeconds,
  playMiniGoalCompletionChime,
  playPhaseChime,
  scheduleChime,
  type CueKind,
} from "./phaseCues";

/** Collects the tones that a chime asks for, in the order they sound. */
function tonesOf(kind: CueKind): number[] {
  const tones: Array<{ frequency: number; from: number }> = [];
  const gain = () => ({
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  });
  const context = {
    currentTime: 0,
    destination: {},
    createGain: gain,
    createOscillator: () => {
      const oscillator = {
        frequency: { value: 0 },
        connect: (node: unknown) => node,
        start: (from: number) =>
          tones.push({ frequency: oscillator.frequency.value, from }),
        stop: vi.fn(),
      };
      return oscillator;
    },
  } as unknown as BaseAudioContext;
  scheduleChime(context, kind, 0.7);

  // The lowest tone of every bell; the rest are its overtones.
  const bells = new Map<number, number>();
  for (const { frequency, from } of tones) {
    bells.set(from, Math.min(frequency, bells.get(from) ?? Infinity));
  }
  return [...bells].sort(([a], [b]) => a - b).map(([, frequency]) => frequency);
}

describe("phase chimes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("goes up for work and down for a break", () => {
    const up = (tones: number[]) =>
      tones.every((tone, index) => index === 0 || tone > tones[index - 1]);
    expect(up(tonesOf("work"))).toBe(true);
    expect(up(tonesOf("break").reverse())).toBe(true);
    expect(tonesOf("complete").length).toBeGreaterThan(tonesOf("work").length);
  });

  it("stays short", () => {
    for (const kind of ["work", "break", "complete"] as const) {
      expect(chimeSeconds(kind)).toBeLessThan(3);
    }
  });

  it("no-ops safely when Web Audio is unavailable or refuses", async () => {
    await expect(playPhaseChime("break", 0.5)).resolves.toBe(0);
    await expect(playMiniGoalCompletionChime(0.65)).resolves.toBeUndefined();

    vi.stubGlobal(
      "AudioContext",
      class {
        state = "suspended";
        resume = () => Promise.reject(new Error("not allowed"));
      },
    );
    await expect(playPhaseChime("break", 0.5)).resolves.toBe(0);
  });
});
