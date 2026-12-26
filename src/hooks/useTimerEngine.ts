import { useCallback, useEffect, useRef, useState } from "react";
import { startAppLock, stopAppLock } from "../lib/appLock";
import { playPhaseChime, type CueKind } from "../lib/phaseCues";
import { createSignal } from "../lib/signal";
import {
  createTimerClock,
  getIntervalPhase,
  resetTimerClock,
  timerLimitMs,
  type TimerClock,
} from "../lib/timer";
import {
  DEFAULT_TIMER_SETTINGS,
  type TimerPhase,
  type TimerSettings,
} from "../types";

/** How loud the music stays while a chime plays, and how it comes back. */
const DUCKED = 0.35;
const RELEASE_STEP = 0.1;
const RELEASE_STEP_MS = 60;

interface UseTimerEngineProps {
  getVolume: () => number;
}

export function useTimerEngine({ getVolume }: UseTimerEngineProps) {
  // PERF: a ref keeps `announceTimerCue`, and with it the ticking interval and
  // every play handler, the same between renders.
  const getVolumeRef = useRef(getVolume);
  getVolumeRef.current = getVolume;
  const timerSettingsRef = useRef<TimerSettings>(DEFAULT_TIMER_SETTINGS);
  const timerClockRef = useRef<TimerClock>(createTimerClock());
  const sessionStartedRef = useRef(false);
  const lastAnnouncedPhaseRef = useRef<{
    kind: TimerSettings["kind"];
    phase: TimerPhase | "complete" | null;
    cycleIndex: number | null;
  }>({ kind: DEFAULT_TIMER_SETTINGS.kind, phase: null, cycleIndex: null });

  const duckTimerRef = useRef<number | undefined>(undefined);
  const [duckingMultiplier, setDuckingMultiplier] = useState(1.0);
  const [timerSettings, setTimerSettings] =
    useState<TimerSettings>(DEFAULT_TIMER_SETTINGS);
  const [sessionStarted, setSessionStarted] = useState(false);
  // PERF: a signal, not state — see lib/signal.ts.
  const [elapsed] = useState(() => createSignal(0));

  const setSessionActive = useCallback((active: boolean) => {
    const wasActive = sessionStartedRef.current;
    sessionStartedRef.current = active;
    setSessionStarted(active);
    if (active && !wasActive && timerSettingsRef.current.appLockEnabled) {
      void startAppLock(timerSettingsRef.current.allowedApps);
    } else if (!active && wasActive) {
      void stopAppLock();
    }
  }, []);

  const resetPhaseCueBaseline = useCallback(
    (settings: TimerSettings, elapsedMs = 0) => {
      if (settings.kind !== "intervals") {
        lastAnnouncedPhaseRef.current = {
          kind: settings.kind,
          phase: null,
          cycleIndex: null,
        };
        return;
      }
      const phaseState = getIntervalPhase(elapsedMs, settings);
      lastAnnouncedPhaseRef.current = {
        kind: "intervals",
        phase: phaseState.phase,
        cycleIndex: phaseState.cycleIndex,
      };
    },
    [],
  );

  /** Makes room for a chime: the music steps back and then returns gently. */
  const duckMusic = useCallback((seconds: number) => {
    window.clearTimeout(duckTimerRef.current);
    let level = DUCKED;
    setDuckingMultiplier(level);
    const release = () => {
      level = Math.min(1, level + RELEASE_STEP);
      setDuckingMultiplier(level);
      if (level < 1) {
        duckTimerRef.current = window.setTimeout(release, RELEASE_STEP_MS);
      }
    };
    duckTimerRef.current = window.setTimeout(release, seconds * 1000);
  }, []);
  useEffect(() => () => window.clearTimeout(duckTimerRef.current), []);

  const playCue = useCallback(
    (kind: CueKind) => {
      void playPhaseChime(kind, getVolumeRef.current()).then((seconds) => {
        if (seconds > 0) duckMusic(seconds);
      });
    },
    [duckMusic],
  );

  const announceTimerCue = useCallback(
    (kind: CueKind, settings: TimerSettings) => {
      if (settings.phaseSoundEnabled) playCue(kind);
    },
    [playCue],
  );

  /** A countdown that ran to its end starts over with the next session. */
  const rewindFinishedTimer = useCallback(() => {
    const settings = timerSettingsRef.current;
    const limitMs = timerLimitMs(settings);
    if (limitMs === null || elapsed.get() * 1000 < limitMs) return;
    resetTimerClock(timerClockRef.current);
    resetPhaseCueBaseline(settings);
    elapsed.set(0);
  }, [elapsed, resetPhaseCueBaseline]);

  const startSession = useCallback(() => {
    const wasActive = sessionStartedRef.current;
    // Any way of starting music begins a session, also picking a track. It
    // must not run straight into the end of the previous one.
    if (!wasActive) rewindFinishedTimer();
    setSessionActive(true);
    if (!wasActive) announceTimerCue("work", timerSettingsRef.current);
  }, [announceTimerCue, rewindFinishedTimer, setSessionActive]);

  return {
    timerSettings,
    setTimerSettings,
    timerSettingsRef,
    timerClockRef,
    sessionStarted,
    setSessionStarted,
    sessionStartedRef,
    setSessionActive,
    elapsed,
    lastAnnouncedPhaseRef,
    duckingMultiplier,
    announceTimerCue,
    playCue,
    rewindFinishedTimer,
    startSession,
  };
}
