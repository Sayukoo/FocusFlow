export type CueKind = "work" | "break" | "complete";

interface Note {
  frequency: number;
  /** Seconds. */
  start: number;
  ring: number;
}

/**
 * The sounds of a session. The direction says what happens: up means work,
 * down means rest. The end is a chord that unfolds and rings out.
 */
const CHIMES: Record<CueKind, Note[]> = {
  work: [
    { frequency: 392, start: 0, ring: 0.9 },
    { frequency: 523.25, start: 0.16, ring: 1 },
    { frequency: 659.25, start: 0.32, ring: 1.5 },
  ],
  break: [
    { frequency: 659.25, start: 0, ring: 1.2 },
    { frequency: 523.25, start: 0.26, ring: 1.3 },
    { frequency: 392, start: 0.52, ring: 2 },
  ],
  complete: [
    { frequency: 523.25, start: 0, ring: 1.8 },
    { frequency: 659.25, start: 0.14, ring: 1.8 },
    { frequency: 783.99, start: 0.28, ring: 1.9 },
    { frequency: 1046.5, start: 0.42, ring: 2.4 },
  ],
};

/** A bell: its quieter overtones fade sooner than the tone itself. */
const PARTIALS = [
  { ratio: 1, level: 1, ring: 1 },
  { ratio: 2, level: 0.28, ring: 0.6 },
  { ratio: 3, level: 0.1, ring: 0.35 },
];

/** The music steps back in this time (see `duckMusic` in useTimerEngine). */
const LEAD_SECONDS = 0.08;

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioContextCtor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextCtor) return null;

  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new AudioContextCtor();
  }
  return sharedAudioContext;
}

export function chimeSeconds(kind: CueKind): number {
  return LEAD_SECONDS + Math.max(...CHIMES[kind].map(({ start, ring }) => start + ring));
}

/** Plays into any context, so a chime can also be rendered and measured. */
export function scheduleChime(
  context: BaseAudioContext,
  kind: CueKind,
  volume: number,
): void {
  const peak = Math.min(0.26, Math.max(0.07, volume * 0.26));
  for (const { frequency, start, ring } of CHIMES[kind]) {
    const from = context.currentTime + LEAD_SECONDS + start;
    for (const partial of PARTIALS) {
      const to = from + ring * partial.ring;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency * partial.ratio;
      gain.gain.setValueAtTime(0.0001, from);
      gain.gain.exponentialRampToValueAtTime(peak * partial.level, from + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, to);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(from);
      oscillator.stop(to + 0.02);
    }
  }
}

/** Resolves to the length of the chime in seconds, or 0 if there is no sound. */
export async function playPhaseChime(kind: CueKind, volume = 0.72): Promise<number> {
  try {
    const context = getAudioContext();
    if (!context) return 0;
    if (context.state === "suspended") await context.resume();
    scheduleChime(context, kind, volume);
    return chimeSeconds(kind);
  } catch {
    return 0;
  }
}

export async function playMiniGoalCompletionChime(
  volume = 0.65,
): Promise<void> {
  const context = getAudioContext();
  if (!context) return;

  try {
    if (context.state === "suspended") {
      await context.resume();
    }
  } catch {
    return;
  }

  const now = context.currentTime;
  const gainLevel = Math.min(0.2, Math.max(0.04, volume * 0.18));

  const tones: Array<{
    frequency: number;
    start: number;
    duration: number;
    type: OscillatorType;
    popGlissando?: boolean;
  }> = [
    { frequency: 659.25, start: 0, duration: 0.11, type: "sine", popGlissando: true },
    { frequency: 987.77, start: 0.04, duration: 0.14, type: "sine" },
    { frequency: 1318.51, start: 0.09, duration: 0.20, type: "triangle" },
  ];

  for (const tone of tones) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = tone.type;

    if (tone.popGlissando) {
      oscillator.frequency.setValueAtTime(tone.frequency * 0.78, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        tone.frequency,
        now + 0.025,
      );
    } else {
      oscillator.frequency.setValueAtTime(tone.frequency, now + tone.start);
    }

    gain.gain.setValueAtTime(0.0001, now + tone.start);
    gain.gain.exponentialRampToValueAtTime(
      gainLevel,
      now + tone.start + 0.015,
    );
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      now + tone.start + tone.duration,
    );

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now + tone.start);
    oscillator.stop(now + tone.start + tone.duration + 0.02);
  }
}
