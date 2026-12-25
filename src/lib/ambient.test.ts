import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AMBIENT_SOUND_IDS, createAmbientEngine, renderAmbientLoop } from "./ambient";
import { SILENT_AMBIENT } from "./preferences";

const SAMPLE_RATE = 4_000;

function seededRandom() {
  let state = 1;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

describe("renderAmbientLoop", () => {
  it.each(AMBIENT_SOUND_IDS)("renders a usable %s loop", (id) => {
    const samples = renderAmbientLoop(id, SAMPLE_RATE, seededRandom());
    let energy = 0;
    let peak = 0;
    let largestStep = 0;
    for (let i = 0; i < samples.length; i += 1) {
      energy += samples[i] ** 2;
      peak = Math.max(peak, Math.abs(samples[i]));
      if (i > 0) largestStep = Math.max(largestStep, Math.abs(samples[i] - samples[i - 1]));
    }
    const rms = Math.sqrt(energy / samples.length);
    expect(rms).toBeGreaterThan(0.05);
    expect(rms).toBeLessThan(0.16);
    expect(peak).toBeLessThanOrEqual(1);
    // Jumping back to the start is no harsher than any other step in the loop.
    expect(Math.abs(samples[0] - samples[samples.length - 1])).toBeLessThanOrEqual(largestStep);
  });

  it("is deterministic for a given random sequence", () => {
    expect(renderAmbientLoop("rain", SAMPLE_RATE, seededRandom())).toEqual(
      renderAmbientLoop("rain", SAMPLE_RATE, seededRandom()),
    );
  });
});

function createFakeContext() {
  const param = () => ({
    value: 0,
    cancelScheduledValues: vi.fn(),
    setTargetAtTime: vi.fn(),
  });
  const node = { connect: vi.fn() };
  const context = {
    state: "running",
    currentTime: 0,
    destination: {},
    createGain: vi.fn(() => ({ ...node, gain: param() })),
    createBuffer: vi.fn(() => ({ copyToChannel: vi.fn() })),
    createBufferSource: vi.fn(() => ({ ...node, start: vi.fn(), stop: vi.fn() })),
    suspend: vi.fn(async () => {
      context.state = "suspended";
    }),
    resume: vi.fn(async () => {
      context.state = "running";
    }),
    close: vi.fn(async () => {
      context.state = "closed";
    }),
  };
  return context;
}

describe("createAmbientEngine", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const renderLoop = vi.fn(async () => [new Float32Array(8), new Float32Array(8)]);

  it("creates nothing until a sound is audible and suspends in silence", async () => {
    const context = createFakeContext();
    const create = vi.fn(() => context as unknown as AudioContext);
    const engine = createAmbientEngine(create, renderLoop);

    engine.setAudible(true);
    engine.setLevels(SILENT_AMBIENT);
    engine.setAudible(false);
    engine.setLevels({ ...SILENT_AMBIENT, brown: 0.5 });
    expect(create).not.toHaveBeenCalled();

    engine.setAudible(true);
    // Dragging the slider while the loop renders must not start it twice.
    engine.setLevels({ ...SILENT_AMBIENT, brown: 0.6 });
    await vi.advanceTimersByTimeAsync(0);
    expect(create).toHaveBeenCalledOnce();
    expect(renderLoop).toHaveBeenCalledOnce();
    expect(context.createBufferSource).toHaveBeenCalledOnce();

    engine.setAudible(false);
    vi.advanceTimersByTime(1_000);
    expect(context.suspend).toHaveBeenCalledOnce();

    engine.setAudible(true);
    expect(context.resume).toHaveBeenCalledOnce();
    // The loop is rendered once and then reused.
    expect(context.createBufferSource).toHaveBeenCalledOnce();

    engine.dispose();
    expect(context.close).toHaveBeenCalledOnce();
  });

  it("drops a loop that finishes rendering after the engine is gone", async () => {
    const context = createFakeContext();
    const engine = createAmbientEngine(
      () => context as unknown as AudioContext,
      renderLoop,
    );
    engine.setAudible(true);
    engine.setLevels({ ...SILENT_AMBIENT, wind: 1 });
    engine.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(context.createBufferSource).not.toHaveBeenCalled();
  });
});
