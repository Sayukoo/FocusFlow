import {
  type CueKind,
  type VoicePackId,
  voiceCueFileForPhase,
  voicePackAssetUrl,
} from "./voicePacks";
export type { CueKind, VoicePackId } from "./voicePacks";

interface PhaseCueOptions {
  phase: CueKind;
  breakDurationMinutes?: number;
  cycleIndex?: number;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  voicePack?: VoicePackId;
  volume?: number;
  onVoiceStart?: () => void;
  onVoiceEnd?: () => void;
}

let sharedAudioContext: AudioContext | null = null;
let activeVoiceAudio: HTMLAudioElement | null = null;
let activeVoiceResolve: ((played: boolean) => void) | null = null;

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

/**
 * Drop the shared context so the next cue builds a fresh one.
 *
 * `getAudioContext` only ever recreated a CLOSED context. A context left in
 * "suspended" by the WebView autoplay policy (or by the window being hidden to
 * the tray) stayed cached forever, so once its `resume()` rejected — the
 * rejection was swallowed — every later `resume()` attempt failed the same way
 * and `playSoftPhaseChime` / `playMiniGoalCompletionChime` returned silently
 * for the rest of the session. Rebuilding turns a permanent silent failure into
 * a self-healing one.
 */
function discardAudioContext(): void {
  const context = sharedAudioContext;
  sharedAudioContext = null;
  if (!context) return;
  void context.close().catch(() => {
    // Already closed or closing; nothing to recover.
  });
}

/** Resume a suspended context, rebuilding it if the resume is refused. */
async function ensureAudioContextRunning(): Promise<AudioContext | null> {
  const context = getAudioContext();
  if (!context) return null;
  if (context.state !== "suspended") return context;
  try {
    await context.resume();
  } catch {
    discardAudioContext();
    return null;
  }
  return context;
}

function toneSequence(kind: CueKind): Array<{ frequency: number; start: number; duration: number }> {
  if (kind === "break") {
    return [
      { frequency: 523.25, start: 0, duration: 0.16 },
      { frequency: 392, start: 0.18, duration: 0.22 },
    ];
  }
  if (kind === "complete") {
    return [
      { frequency: 440, start: 0, duration: 0.14 },
      { frequency: 554.37, start: 0.16, duration: 0.14 },
      { frequency: 659.25, start: 0.32, duration: 0.22 },
    ];
  }
  return [
    { frequency: 392, start: 0, duration: 0.16 },
    { frequency: 523.25, start: 0.18, duration: 0.22 },
  ];
}

export async function playSoftPhaseChime(
  kind: CueKind,
  volume = 0.72,
): Promise<void> {
  const context = await ensureAudioContextRunning();
  if (!context) return;

  const now = context.currentTime;
  const gainLevel = Math.min(0.18, Math.max(0.04, volume * 0.16));

  for (const tone of toneSequence(kind)) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = tone.frequency;
    gain.gain.setValueAtTime(0.0001, now + tone.start);
    gain.gain.exponentialRampToValueAtTime(
      gainLevel,
      now + tone.start + 0.02,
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

export async function playMiniGoalCompletionChime(
  volume = 0.65,
): Promise<void> {
  const context = await ensureAudioContextRunning();
  if (!context) return;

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

function stopActiveVoice(): void {
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  if (activeVoiceAudio) {
    activeVoiceAudio.pause();
    activeVoiceAudio.currentTime = 0;
    activeVoiceAudio = null;
  }
  activeVoiceResolve?.(false);
  activeVoiceResolve = null;
}

function pickPolishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((voice) => /^pl(-|$)/i.test(voice.lang)) ??
    voices.find((voice) => /polish/i.test(voice.name)) ??
    null
  );
}

export function speakPhaseCue(
  kind: CueKind,
  breakDurationMinutes = 5,
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !window.speechSynthesis ||
    typeof SpeechSynthesisUtterance === "undefined"
  ) {
    return Promise.resolve(false);
  }

  const minutes = Math.max(1, Math.round(breakDurationMinutes));
  const text =
    kind === "break"
      ? `Teraz jest przerwa. ${minutes} ${minutes === 1 ? "minuta" : "minut"}.`
      : kind === "complete"
        ? "Koniec sesji."
        : "Czas na pracę.";

  stopActiveVoice();

  return new Promise<boolean>((resolve) => {
    let finished = false;
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

    let speakTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = (played: boolean) => {
      if (finished) return;
      finished = true;
      if (timeoutTimer) clearTimeout(timeoutTimer);
      if (speakTimer) clearTimeout(speakTimer);
      if (activeVoiceResolve === finish) activeVoiceResolve = null;
      resolve(played);
    };

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "pl-PL";
    utterance.rate = 0.96;
    utterance.pitch = 1;
    utterance.volume = 1;
    const voice = pickPolishVoice();
    if (voice) utterance.voice = voice;

    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);

    // Safety net: speechSynthesis can hang without events; resolve false
    // (not played) so callers don't mistake a stall for success.
    // stopActiveVoice() clears this via finish(false) through activeVoiceResolve.
    timeoutTimer = setTimeout(() => finish(false), 15_000);
    activeVoiceResolve = finish;

    // Hand `speak` to a LATER macrotask than `stopActiveVoice`'s `cancel()`.
    //
    // `stopActiveVoice()` runs synchronously just above, and Chromium drops an
    // utterance queued in the same task as a pending `cancel()` — firing
    // NEITHER `onend` NOR `onerror`. The cue then never played, and because
    // `announcePhaseTransition` awaits this promise with `onVoiceEnd` in a
    // `finally`, `restoreMusic` was not reached either: `duckingMultiplier`
    // stayed at 0.2 and the music played at 20% volume for the whole 15s safety
    // timeout. Deferring lets the cancel settle first, and the timeout still
    // covers a genuine hang.
    speakTimer = setTimeout(() => {
      speakTimer = null;
      // Already superseded by `stopActiveVoice` before we got here.
      if (finished) return;
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        finish(false);
      }
    }, 0);
  });
}

export async function playVoicePackCue(
  pack: VoicePackId,
  phase: CueKind,
  volume = 0.72,
  cycleIndex = 0,
): Promise<boolean> {
  const url = voicePackAssetUrl(pack, voiceCueFileForPhase(phase, cycleIndex));
  if (!url || typeof Audio === "undefined") return false;

  stopActiveVoice();

  return new Promise((resolve) => {
    let settled = false;
    let audio: HTMLAudioElement | undefined;
    const finish = (played: boolean) => {
      if (settled) return;
      settled = true;
      if (audio && activeVoiceAudio === audio) activeVoiceAudio = null;
      if (activeVoiceResolve === finish) activeVoiceResolve = null;
      resolve(played);
    };
    let source: string;
    try {
      source =
        typeof window === "undefined" ? url : new URL(url, window.location.href).href;
      audio = new Audio(source);
    } catch {
      // A malformed asset path or a WebView that refuses `new Audio` used to
      // REJECT this promise, which the caller discards with `void` — an
      // unhandled rejection in the console on every phase transition.
      finish(false);
      return;
    }
    const element = audio;
    activeVoiceAudio = element;
    activeVoiceResolve = finish;
    element.preload = "auto";
    element.volume = Math.min(1, Math.max(0, volume));
    element.addEventListener(
      "ended",
      () => finish(true),
      { once: true },
    );
    element.addEventListener(
      "error", () => finish(false),
      { once: true },
    );
    void element.play().then(
      () => undefined,
      () => finish(false),
    );
  });
}

/**
 * Monotonic token for in-flight cues. `announcePhaseTransition` suspends on
 * the chime before it reaches `stopActiveVoice()`, so two transitions landing
 * close together used to interleave and cut a spoken cue off mid-sentence.
 */
let cueSequence = 0;

export async function announcePhaseTransition(
  options: PhaseCueOptions,
): Promise<void> {
  const {
    phase,
    breakDurationMinutes = 5,
    cycleIndex = 0,
    soundEnabled,
    voiceEnabled,
    voicePack = "calm-female",
    onVoiceStart,
    onVoiceEnd,
    volume = 0.72,
  } = options;

  const sequence = ++cueSequence;
  const isCurrent = () => sequence === cueSequence;

  if (soundEnabled) {
    await playSoftPhaseChime(phase, volume);
  }
  // A newer cue took over while we were playing the chime.
  if (!isCurrent() || !voiceEnabled || (phase === "work" && cycleIndex <= 0)) return;

  onVoiceStart?.();
  try {
    const played = await playVoicePackCue(
      voicePack,
      phase,
      volume,
      cycleIndex,
    );
    if (played || !isCurrent()) return;

    await speakPhaseCue(phase, breakDurationMinutes);
  } finally {
    onVoiceEnd?.();
  }
}
