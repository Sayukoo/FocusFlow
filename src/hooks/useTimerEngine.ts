import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { startAppLock, stopAppLock } from "../lib/appLock";
import { announcePhaseTransition } from "../lib/phaseCues";
import {
  createTimerClock,
  getIntervalPhase,
  type TimerClock,
} from "../lib/timer";
import {
  DEFAULT_TIMER_SETTINGS,
  type TimerPhase,
  type TimerSettings,
} from "../types";

/**
 * The timer engine and the playback engine need each other: the timer ducks
 * the music while a spoken cue plays, and the playback engine starts/ends
 * focus sessions. That cycle is broken with REFS, never with inline getters.
 *
 * Passing `getAudioElement: () => engine.audioRef.current` created a new
 * function on every render, so `announceTimerCue` (a `useCallback` listing it
 * as a dep) got a new identity on every render, which cascaded:
 *   announceTimerCue -> startSession -> loadTrack -> selectTrack/playNext/
 *   togglePlay -> every App.tsx handler -> every `memo()` in the tree.
 * It also forced the 500 ms timer `setInterval` in `useAudioLibrary` to tear
 * itself down and immediately re-run `tick()` synchronously on EVERY commit,
 * because that effect depends on `announceTimerCue`.
 *
 * The refs below are created once in `useAudioLibrary` and handed to both
 * engines, so the getters derived from them are stable for the app's lifetime.
 */
interface UseTimerEngineProps {
  /** Live ref to the currently active <audio> element. */
  audioElementRef: RefObject<HTMLAudioElement | null>;
  /** Live ref to the user's volume (0..1), before ducking is applied. */
  volumeRef: RefObject<number>;
}

export function useTimerEngine({
  audioElementRef,
  volumeRef,
}: UseTimerEngineProps) {
  const getAudioElement = useCallback(
    () => audioElementRef.current,
    [audioElementRef],
  );
  const getVolume = useCallback(() => volumeRef.current, [volumeRef]);
  const timerSettingsRef = useRef<TimerSettings>(DEFAULT_TIMER_SETTINGS);
  const timerClockRef = useRef<TimerClock>(createTimerClock());
  const sessionStartedRef = useRef(false);
  const voiceCueSequenceRef = useRef(0);
  const lastAnnouncedPhaseRef = useRef<{
    kind: TimerSettings["kind"];
    phase: TimerPhase | "complete" | null;
    cycleIndex: number | null;
  }>({ kind: DEFAULT_TIMER_SETTINGS.kind, phase: null, cycleIndex: null });

  const duckingMultiplierRef = useRef(1.0);
  const [duckingMultiplier, setDuckingMultiplier] = useState(1.0);
  const [timerSettings, setTimerSettings] =
    useState<TimerSettings>(DEFAULT_TIMER_SETTINGS);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [elapsed, setElapsed] = useState(0);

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

  const announceTimerCue = useCallback(
    (
      phase: TimerPhase | "complete",
      settings: TimerSettings,
      cycleIndex = 0,
    ) => {
      if (!settings.phaseSoundEnabled && !settings.phaseVoiceEnabled) return;
      const voiceCueId = ++voiceCueSequenceRef.current;
      const musicAudio = getAudioElement();
      const currentVolume = getVolume();

      const duckMusic = () => {
        if (
          !settings.phaseVoiceEnabled ||
          voiceCueId !== voiceCueSequenceRef.current
        ) {
          return;
        }
        duckingMultiplierRef.current = 0.2;
        setDuckingMultiplier(0.2);
        if (musicAudio && !musicAudio.paused) {
          musicAudio.volume = Math.max(0, currentVolume * 0.2);
        }
      };
      const restoreMusic = () => {
        // Lift the duck unless a NEWER cue is currently speaking.
        //
        // `announcePhaseTransition` runs `onVoiceEnd` from a `finally`, so a
        // superseded cue's restore fires *after* the newer cue already ducked:
        // lifting unconditionally played the new spoken cue at full music
        // volume. The `voiceCueId` check is what prevents that.
        //
        // The previous version dropped this check entirely, which fixed the
        // stuck-at-20% symptom but not its cause. It cannot get stuck here:
        // every path that ducks also reaches this `finally`, and the surviving
        // (newest) cue is always the one allowed to lift.
        if (voiceCueId !== voiceCueSequenceRef.current) return;
        duckingMultiplierRef.current = 1.0;
        setDuckingMultiplier(1.0);
        if (!musicAudio) return;
        // Re-read the live volume instead of the value captured before the cue:
        // the user may have moved the volume slider while the cue was speaking.
        if (getAudioElement() === musicAudio) {
          musicAudio.volume = Math.min(1, Math.max(0, getVolume()));
        }
      };
      // Cues are best-effort: a terminal catch keeps a WebView audio quirk
      // from surfacing as an unhandled rejection.
      void announcePhaseTransition({
        phase,
        breakDurationMinutes: settings.breakDurationMinutes,
        cycleIndex,
        soundEnabled: settings.phaseSoundEnabled,
        voiceEnabled: settings.phaseVoiceEnabled,
        voicePack: settings.voicePack,
        volume: currentVolume,
        onVoiceStart: duckMusic,
        onVoiceEnd: restoreMusic,
      }).catch(() => {
        // Intentionally ignored.
      });
    },
    [getAudioElement, getVolume],
  );

  const startSession = useCallback(() => {
    setSessionActive(true);
  }, [setSessionActive]);

  /**
   * Indirection handed to the playback engine. Kept in a ref (synced in an
   * effect, never during render) so `loadTrack` never has to list
   * `startSession` as a dependency and therefore keeps a stable identity for
   * the hook's whole lifetime — every `memo()` below it depends on that.
   */
  const startSessionRef = useRef(startSession);
  useEffect(() => {
    startSessionRef.current = startSession;
  }, [startSession]);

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
    setElapsed,
    lastAnnouncedPhaseRef,
    duckingMultiplier,
    duckingMultiplierRef,
    setDuckingMultiplier,
    resetPhaseCueBaseline,
    announceTimerCue,
    startSession,
    startSessionRef,
  };
}
