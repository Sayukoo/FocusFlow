import type { AmbientLevels, AmbientSoundId } from "../types";

export const AMBIENT_SOUND_IDS: AmbientSoundId[] = [
  "rain",
  "waves",
  "wind",
  "fire",
  "brown",
  "purr",
];

/** Lower than the usual 44.1 kHz: noise loses nothing audible, memory halves. */
export const AMBIENT_SAMPLE_RATE = 32_000;

const LOOP_SECONDS: Record<AmbientSoundId, number> = {
  rain: 11,
  waves: 24,
  wind: 23,
  fire: 17,
  brown: 9,
  purr: 14,
};

/** Overlap folded back onto the start so a loop has no audible seam. */
const SEAM_SECONDS = 1.5;

const TARGET_RMS: Record<AmbientSoundId, number> = {
  rain: 0.11,
  waves: 0.12,
  wind: 0.11,
  fire: 0.08,
  brown: 0.13,
  purr: 0.1,
};

type Generator = (time: number) => number;

const TAU = Math.PI * 2;

/** One-pole low-pass; `cutoff` in Hz may change per sample. */
function createLowPass(sampleRate: number) {
  let state = 0;
  let alpha = 0;
  let alphaCutoff = -1;
  return (input: number, cutoff: number) => {
    if (cutoff !== alphaCutoff) {
      alphaCutoff = cutoff;
      alpha = 1 - Math.exp((-TAU * cutoff) / sampleRate);
    }
    state += alpha * (input - state);
    return state;
  };
}

function createBrownNoise(random: () => number): () => number {
  let last = 0;
  return () => {
    last = (last + 0.02 * (random() * 2 - 1)) / 1.02;
    return last * 3.5;
  };
}

/** Sparse decaying bursts: raindrops and crackling embers. */
function createBursts(
  sampleRate: number,
  random: () => number,
  options: { perSecond: number; minHz: number; maxHz: number; decayMs: number },
): () => number {
  let level = 0;
  let decay = 0;
  let frequency = 0;
  let phase = 0;
  return () => {
    if (random() < options.perSecond / sampleRate) {
      level = random() ** 2;
      frequency = options.minHz + random() * (options.maxHz - options.minHz);
      decay = Math.exp(
        -1 / ((options.decayMs * (0.4 + random()) * sampleRate) / 1000),
      );
      phase = 0;
    }
    if (level < 1e-4) return 0;
    level *= decay;
    phase += (TAU * frequency) / sampleRate;
    return level * Math.sin(phase);
  };
}

function createGenerator(
  id: AmbientSoundId,
  sampleRate: number,
  random: () => number,
): Generator {
  const white = () => random() * 2 - 1;
  const loop = LOOP_SECONDS[id];
  // Slow movement built from whole cycles per loop, so it repeats seamlessly.
  const sway = (time: number, cycles: number, offset = 0) =>
    0.5 + 0.5 * Math.sin((TAU * cycles * time) / loop + offset);

  if (id === "brown") {
    const brown = createBrownNoise(random);
    return () => brown();
  }

  if (id === "purr") {
    const throat = createLowPass(sampleRate);
    const chest = createLowPass(sampleRate);
    let beat = 0;
    return (time) => {
      // Nine breaths per loop: out a little longer, lower and louder than in.
      const breath = ((((time * 9) / loop) % 1) + 1) % 1;
      const out = breath < 0.56;
      const part = out ? breath / 0.56 : (breath - 0.56) / 0.44;
      const swell = Math.sin(Math.PI * part) ** 0.6 * (out ? 1 : 0.7);
      // A purr is some 26 soft knocks per second, each dying away quickly.
      beat = (beat + (out ? 25 : 28) / sampleRate) % 1;
      const knock = (1 - Math.exp(-beat * 60)) * Math.exp(-beat * 5.5);
      const noise = white();
      return (
        swell *
        knock *
        (throat(noise, 420) * 1.6 +
          chest(noise, 130) * 2.6 +
          0.45 * Math.sin(TAU * 3 * beat))
      );
    };
  }

  if (id === "rain") {
    const body = createLowPass(sampleRate);
    const rumble = createLowPass(sampleRate);
    const drops = createBursts(sampleRate, random, {
      perSecond: 46,
      minHz: 1_400,
      maxHz: 4_600,
      decayMs: 5,
    });
    return (time) => {
      const noise = white();
      const hiss = body(noise, 5_200) - rumble(noise, 420);
      return hiss * (0.62 + 0.12 * sway(time, 2)) + drops() * 0.85;
    };
  }

  if (id === "waves") {
    const surf = createLowPass(sampleRate);
    const deep = createBrownNoise(random);
    return (time) => {
      // Three swells per loop: quick rise, long retreat.
      const swell = (phase: number) => {
        const t = (((time * 3) / loop + phase) % 1 + 1) % 1;
        return t < 0.34
          ? Math.sin((t / 0.34) * (Math.PI / 2)) ** 2
          : Math.cos(((t - 0.34) / 0.66) * (Math.PI / 2)) ** 2;
      };
      const near = swell(0);
      const far = swell(0.46) * 0.45;
      const height = near + far;
      return surf(white(), 380 + 2_300 * near) * (0.1 + height) + deep() * 0.16;
    };
  }

  if (id === "wind") {
    const upper = createLowPass(sampleRate);
    const lower = createLowPass(sampleRate);
    return (time) => {
      const gust =
        0.5 * sway(time, 2) + 0.3 * sway(time, 5, 1.7) + 0.2 * sway(time, 9, 4);
      const centre = 240 + 760 * gust;
      const noise = white();
      return (upper(noise, centre) - lower(noise, centre * 0.32)) * (0.35 + 1.5 * gust);
    };
  }

  const bed = createBrownNoise(random);
  const hiss = createLowPass(sampleRate);
  const crackle = createBursts(sampleRate, random, {
    perSecond: 9,
    minHz: 900,
    maxHz: 3_400,
    decayMs: 7,
  });
  const pops = createBursts(sampleRate, random, {
    perSecond: 1.3,
    minHz: 260,
    maxHz: 700,
    decayMs: 26,
  });
  return (time) =>
    bed() * (0.5 + 0.2 * sway(time, 7)) +
    hiss(white(), 900) * 0.12 +
    crackle() * 0.9 +
    pops() * 0.9;
}

/**
 * Renders one channel of a seamless loop. Pure: the same `random` sequence
 * gives the same samples, which keeps it testable without Web Audio.
 */
export function renderAmbientLoop(
  id: AmbientSoundId,
  sampleRate = AMBIENT_SAMPLE_RATE,
  random: () => number = Math.random,
): Float32Array<ArrayBuffer> {
  const length = Math.round(LOOP_SECONDS[id] * sampleRate);
  const seam = Math.round(SEAM_SECONDS * sampleRate);
  const next = createGenerator(id, sampleRate, random);
  const samples = new Float32Array(length);

  // Let the filters settle before the first audible sample.
  for (let i = -seam; i < 0; i += 1) next(i / sampleRate);
  for (let i = 0; i < length; i += 1) samples[i] = next(i / sampleRate);

  // Equal-power crossfade of the continuation into the beginning.
  for (let i = 0; i < seam; i += 1) {
    const t = i / seam;
    samples[i] =
      samples[i] * Math.sin((t * Math.PI) / 2) +
      next((length + i) / sampleRate) * Math.cos((t * Math.PI) / 2);
  }

  let energy = 0;
  for (const sample of samples) energy += sample * sample;
  const scale = TARGET_RMS[id] / (Math.sqrt(energy / length) || 1);
  for (let i = 0; i < length; i += 1) {
    samples[i] = Math.max(-1, Math.min(1, samples[i] * scale));
  }
  return samples;
}

type LoopChannels = Float32Array<ArrayBuffer>[];

/** Renders a loop off the main thread: it takes long enough to drop frames. */
function renderInWorker(id: AmbientSoundId): Promise<LoopChannels> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./ambientWorker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }: MessageEvent<LoopChannels>) => {
      worker.terminate();
      resolve(data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error(`Could not render ambient sound: ${id}`));
    };
    worker.postMessage(id);
  });
}

/** Perceived loudness is closer to a square curve than to a straight line. */
function levelToGain(level: number): number {
  return level * level;
}

const FADE_SECONDS = 0.5;

interface AmbientVoice {
  gain: GainNode;
  source: AudioBufferSourceNode;
}

export interface AmbientEngine {
  setLevels: (levels: AmbientLevels) => void;
  setAudible: (audible: boolean) => void;
  /** 0–1 multiplier used while a spoken cue plays. */
  setDuck: (multiplier: number) => void;
  dispose: () => void;
}

/**
 * Mixes the generated loops. Sounds are rendered on first use, and the audio
 * context is suspended whenever nothing is audible, so silence costs nothing.
 */
export function createAmbientEngine(
  createContext: () => AudioContext = () => new AudioContext(),
  renderLoop: (id: AmbientSoundId) => Promise<LoopChannels> = renderInWorker,
): AmbientEngine {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let levels: AmbientLevels | null = null;
  let audible = false;
  let duck = 1;
  let suspendTimer: ReturnType<typeof setTimeout> | undefined;
  const voices = new Map<AmbientSoundId, AmbientVoice>();
  const rendering = new Set<AmbientSoundId>();

  const fadeTo = (param: AudioParam, value: number, now: number) => {
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, FADE_SECONDS / 3);
  };

  const addVoice = (
    ctx: AudioContext,
    output: AudioNode,
    id: AmbientSoundId,
    channels: LoopChannels,
  ) => {
    const buffer = ctx.createBuffer(
      channels.length,
      channels[0].length,
      AMBIENT_SAMPLE_RATE,
    );
    channels.forEach((samples, index) => buffer.copyToChannel(samples, index));
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(output);
    source.start();
    voices.set(id, { gain, source });
  };

  const requestVoice = (ctx: AudioContext, output: AudioNode, id: AmbientSoundId) => {
    if (rendering.has(id)) return;
    rendering.add(id);
    renderLoop(id)
      .then((channels) => {
        // The engine may have been disposed while the worker was busy.
        if (context !== ctx) return;
        addVoice(ctx, output, id, channels);
        sync();
      })
      .catch((error: unknown) => console.warn("Ambient sound failed", error))
      .finally(() => rendering.delete(id));
  };

  const sync = () => {
    const wanted =
      audible && levels !== null
        ? AMBIENT_SOUND_IDS.filter((id) => levels![id] > 0)
        : [];

    clearTimeout(suspendTimer);
    if (wanted.length === 0) {
      if (!context || !master) return;
      const ctx = context;
      fadeTo(master.gain, 0, ctx.currentTime);
      suspendTimer = setTimeout(() => {
        if (ctx.state === "running") void ctx.suspend();
      }, FADE_SECONDS * 1000 + 200);
      return;
    }

    if (!context) {
      context = createContext();
      master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
    }
    if (context.state === "suspended") void context.resume();
    const now = context.currentTime;
    fadeTo(master!.gain, duck, now);
    for (const id of AMBIENT_SOUND_IDS) {
      const level = levels![id];
      const voice = voices.get(id);
      if (voice) fadeTo(voice.gain.gain, levelToGain(level), now);
      else if (level > 0) requestVoice(context, master!, id);
    }
  };

  return {
    setLevels: (next) => {
      levels = next;
      sync();
    },
    setAudible: (next) => {
      if (audible === next) return;
      audible = next;
      sync();
    },
    setDuck: (multiplier) => {
      if (duck === multiplier) return;
      duck = multiplier;
      sync();
    },
    dispose: () => {
      clearTimeout(suspendTimer);
      for (const { source } of voices.values()) source.stop();
      voices.clear();
      rendering.clear();
      const ctx = context;
      context = null;
      master = null;
      if (ctx && ctx.state !== "closed") void ctx.close();
    },
  };
}
