import { useCallback, useEffect, useRef, useState } from "react";
import { getLocalDateString } from "../lib/analytics";
import {
  companionMood,
  type CompanionMood,
  type CompanionReaction,
} from "../lib/companion";
import {
  greetingCue,
  lineFor,
  pettingLine,
  type CompanionCue,
} from "../lib/companionLines";
import { isLateNight, isWishingMinute, type Occasion } from "../lib/occasions";
import type { CompanionKind, MiniGoal, TimerPhase } from "../types";

const GREETING_DELAY_MS = 1_200;
const DROWSY_MS = 90_000;
/** A pause this long is not just a change of track. */
const PAUSED_MS = 20_000;
const CHECK_MS = 20_000;
const EGG_HINT_AFTER_MS = 12 * 60_000;
/** Remarks about playing and pausing would tire if they came every time. */
const REPEAT_AFTER_MS = 10 * 60_000;

const REACTION_MS: Record<CompanionReaction, number> = {
  petted: 1_400,
  dizzy: 2_200,
  lifted: 12_000,
  landed: 900,
  cheer: 1_600,
};

/** A thank-you comes after the hearts, which rise where the bubble will be. */
const THANKS_DELAY_MS = 650;

/** This many strokes within the window below make its head spin. */
const DIZZY_PETS = 9;
const DIZZY_WINDOW_MS = 4_000;

interface CompanionOptions {
  kind: CompanionKind | "none";
  talks: boolean;
  occasion: Occasion | null;
  isPlaying: boolean;
  phase: TimerPhase | null;
  miniGoals: MiniGoal[];
  dailyGoalReached: boolean;
  /** Things on screen that wait to be found. */
  eggHidden: boolean;
  starWaiting: boolean;
}

export interface CompanionLife {
  mood: CompanionMood;
  reaction: CompanionReaction | null;
  /** Grows with every reaction, so the same one can play twice in a row. */
  beat: number;
  /** What it is saying, if anything. */
  line: string | null;
  /** Grows with every occasion for confetti. */
  celebrations: number;
  pet: () => void;
  notice: (cue: CompanionCue) => void;
}

/** What the companion does and says in response to the session. */
export function useCompanion(options: CompanionOptions): CompanionLife {
  const { isPlaying, phase, miniGoals, dailyGoalReached } = options;
  const [drowsy, setDrowsy] = useState(false);
  const [reaction, setReaction] = useState<CompanionReaction | null>(null);
  const [beat, setBeat] = useState(0);
  const [line, setLine] = useState<string | null>(null);
  const [celebrations, setCelebrations] = useState(0);
  const mood = companionMood({ isPlaying, phase, drowsy });

  const latest = useRef({ ...options, mood });
  latest.current = { ...options, mood };
  const lastLine = useRef<string | null>(null);
  const saidAt = useRef<Partial<Record<CompanionCue, number>>>({});
  const strokes = useRef<number[]>([]);
  const dizzyUntil = useRef(0);
  const timers = useRef<{ line?: number; reaction?: number; thanks?: number }>({});
  useEffect(
    () => () => Object.values(timers.current).forEach(window.clearTimeout),
    [],
  );

  const speak = useCallback((text: string) => {
    if (!latest.current.talks || latest.current.kind === "none") return;
    lastLine.current = text;
    setLine(text);
    window.clearTimeout(timers.current.line);
    timers.current.line = window.setTimeout(
      () => setLine(null),
      2_200 + text.length * 55,
    );
  }, []);

  const say = useCallback(
    (cue: CompanionCue, pauseMs = 0) => {
      const now = Date.now();
      if (now - (saidAt.current[cue] ?? -Infinity) < pauseMs) return;
      saidAt.current[cue] = now;
      speak(lineFor(cue, lastLine.current));
    },
    [speak],
  );

  const react = useCallback((next: CompanionReaction) => {
    setReaction(next);
    setBeat((count) => count + 1);
    window.clearTimeout(timers.current.reaction);
    timers.current.reaction = window.setTimeout(
      () => setReaction(null),
      REACTION_MS[next],
    );
  }, []);

  const pet = useCallback(() => {
    const now = Date.now();
    if (now < dizzyUntil.current) return;
    const recent = strokes.current.filter((time) => now - time < DIZZY_WINDOW_MS);
    strokes.current = [...recent, now];
    if (latest.current.mood === "asleep") {
      setDrowsy(false);
      react("petted");
      say("woken");
      return;
    }
    if (strokes.current.length >= DIZZY_PETS) {
      strokes.current = [];
      window.clearTimeout(timers.current.thanks);
      dizzyUntil.current = now + REACTION_MS.dizzy;
      react("dizzy");
      return;
    }
    react("petted");
    const { kind } = latest.current;
    if (kind !== "none" && recent.length % 3 === 0) {
      window.clearTimeout(timers.current.thanks);
      timers.current.thanks = window.setTimeout(
        () => speak(pettingLine(kind, lastLine.current)),
        THANKS_DELAY_MS,
      );
    }
  }, [react, say, speak]);

  const notice = useCallback(
    (cue: CompanionCue) => {
      if (cue === "lifted" || cue === "landed") {
        react(cue);
        // Moving the window is routine; it comments only now and then.
        if (Math.random() < 0.35) say(cue);
        return;
      }
      react("cheer");
      say(cue);
    },
    [react, say],
  );

  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        speak(
          latest.current.occasion?.greeting ?? lineFor(greetingCue(new Date())),
        ),
      GREETING_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [speak]);

  /* ---- Falling asleep -------------------------------------------------- */

  useEffect(() => {
    if (isPlaying) {
      setDrowsy(false);
      return;
    }
    if (drowsy) return;
    const timer = window.setTimeout(() => setDrowsy(true), DROWSY_MS);
    return () => window.clearTimeout(timer);
    // Attention keeps it awake, so every reaction starts the wait again.
  }, [beat, drowsy, isPlaying]);

  /* ---- Following the session ------------------------------------------- */

  const wasPlaying = useRef(isPlaying);
  useEffect(() => {
    if (isPlaying === wasPlaying.current) return;
    wasPlaying.current = isPlaying;
    if (isPlaying) {
      if (latest.current.phase !== "break") say("focus", REPEAT_AFTER_MS);
      return;
    }
    const timer = window.setTimeout(
      () => say("paused", REPEAT_AFTER_MS),
      PAUSED_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isPlaying, say]);

  const lastPhase = useRef(phase);
  useEffect(() => {
    const previous = lastPhase.current;
    lastPhase.current = phase;
    if (!previous || !phase || previous === phase) return;
    react("cheer");
    say(phase === "break" ? "break" : "back");
  }, [phase, react, say]);

  const total = miniGoals.length;
  const done = miniGoals.filter(({ completed }) => completed).length;
  const lastSteps = useRef({ done, total });
  useEffect(() => {
    const previous = lastSteps.current;
    lastSteps.current = { done, total };
    if (total !== previous.total || done <= previous.done) return;
    react("cheer");
    say(done === total ? "all-done" : "step-done");
    if (done === total) setCelebrations((count) => count + 1);
  }, [done, react, say, total]);

  const hadReachedGoal = useRef(dailyGoalReached);
  useEffect(() => {
    const before = hadReachedGoal.current;
    hadReachedGoal.current = dailyGoalReached;
    if (before || !dailyGoalReached) return;
    react("cheer");
    say("daily-goal");
    setCelebrations((count) => count + 1);
  }, [dailyGoalReached, react, say]);

  /* ---- Things it notices on its own ------------------------------------ */

  useEffect(() => {
    const startedAt = Date.now();
    const mentioned = new Set<string>();
    const mention = (cue: CompanionCue, key: string) => {
      if (mentioned.has(key)) return;
      mentioned.add(key);
      say(cue);
    };
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const now = new Date();
      const today = getLocalDateString(now);
      if (isWishingMinute(now)) {
        mention("wish", `wish ${today} ${now.getHours()}`);
      } else if (isLateNight(now) && latest.current.isPlaying) {
        mention("late", `late ${today}`);
      } else if (latest.current.starWaiting) {
        mention("star-hint", `star ${today}`);
      } else if (
        latest.current.eggHidden &&
        now.getTime() - startedAt > EGG_HINT_AFTER_MS
      ) {
        mention("egg-hint", `egg ${today}`);
      }
    }, CHECK_MS);
    return () => window.clearInterval(timer);
  }, [say]);

  return { mood, reaction, beat, line, celebrations, pet, notice };
}
