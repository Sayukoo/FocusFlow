import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stopAppLock } from "../lib/appLock";
import { revokeBrowserTrackUrls } from "../lib/browserTracks";
import {
  findTrackIndex,
  isRemoteTrack,
  isTauriRuntime,
  loadPlayerSnapshot,
  nextTrackIndex,
  previousTrackIndex,
  resolvePlaylistTracks,
  savePlayerSnapshot,
} from "../lib/audio";
import {
  loadShuffleEnabled,
  pickRandomTrackIndex,
  saveShuffleEnabled,
} from "../lib/shuffle";
import { loadRepeatEnabled, saveRepeatEnabled } from "../lib/repeat";
import {
  elapsedSecondsFromMs,
  getIntervalPhase,
  isFocusAnalyticsEligible,
  normalizeTimerSettings,
  pauseTimerClock,
  readTimerElapsedMs,
  resetMiniGoalProgress,
  resetTimerClock,
  startTimerClock,
  timerLimitMs,
} from "../lib/timer";
import {
  calculateStreak,
  formatDailyFocusSummary,
  getTodayStats,
} from "../lib/analytics";
import { useTodayDate } from "./useTodayDate";
import { getTrackCategory } from "../lib/gemini";
import {
  buildDiscordPresencePayload,
  sendDiscordPresenceClear,
  sendDiscordPresenceUpdate,
} from "../lib/discord";
import {
  DEFAULT_TIMER_SETTINGS,
  type PlaybackQueue,
  type RemoteTrackInfo,
  type TimerSettings,
  type Track,
} from "../types";
import { useAnalyticsTracker } from "./useAnalyticsTracker";
import { useAudioPlaybackEngine } from "./useAudioPlaybackEngine";
import { useProfileManager } from "./useProfileManager";
import { useTimerEngine } from "./useTimerEngine";
import { useTrackLibrary } from "./useTrackLibrary";

/**
 * Notices that `playQueue` itself raises for an empty queue. `playQueue` retires
 * ONLY one of these on a successful retry, so it must not wipe unrelated
 * notices the user just earned (import / playback failures).
 *
 * Module scope: it used to be rebuilt inside the hook body on every render.
 */
const QUEUE_MESSAGES = [
  "Favorite a track to build this queue.",
  "No tracks in this queue.",
] as const;

/**
 * Minimum gap between Discord presence IPC calls. The timer heartbeats twice a
 * second; Discord does not need that resolution, and every call is a blocking
 * pipe round-trip on the native side.
 */
const DISCORD_PRESENCE_THROTTLE_MS = 15_000;

export function useAudioLibrary() {
  const {
    profileStore,
    profileStoreRef,
    activeProfileIdRef,
    favoriteTrackIds,
    favoriteTrackIdsRef,
    commitProfileStore,
    selectProfile: rawSelectProfile,
    createProfile,
    deleteProfile,
    toggleFavorite,
  } = useProfileManager();

  const {
    analyticsStore,
    trackFocusTick,
    resetAnalyticsTick,
    recordSessionCompletion,
  } = useAnalyticsTracker();

  // These two refs are owned HERE (not inside useAudioPlaybackEngine) because
  // both engines must reach them: the timer engine ducks the music while a
  // spoken cue plays, and the playback engine owns the values. Owning them at
  // this level lets both engines depend on a STABLE identity instead of on
  // inline getters — see the note in useTimerEngine.
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const volumeRef = useRef(1.0);

  const {
    timerSettings,
    setTimerSettings,
    timerSettingsRef,
    timerClockRef,
    sessionStarted,
    sessionStartedRef,
    setSessionActive,
    elapsed,
    setElapsed,
    lastAnnouncedPhaseRef,
    duckingMultiplier,
    announceTimerCue,
    startSession,
    startSessionRef,
  } = useTimerEngine({
    audioElementRef,
    volumeRef,
  });

  const [repeatEnabled, setRepeatEnabled] = useState(() =>
    loadRepeatEnabled(),
  );
  const repeatEnabledRef = useRef(repeatEnabled);
  useEffect(() => {
    repeatEnabledRef.current = repeatEnabled;
    saveRepeatEnabled(repeatEnabled);
  }, [repeatEnabled]);

  const toggleRepeat = useCallback(() => {
    setRepeatEnabled((previous) => !previous);
  }, []);

  const runningInTauri = useMemo(() => isTauriRuntime(), []);

  const engine = useAudioPlaybackEngine({
    runningInTauri,
    startSessionRef,
    duckingMultiplier,
    audioElementRef,
    volumeRef,
    repeatEnabledRef,
  });

  // Stable per-field bindings (the engine object itself is a fresh literal
  // every render, but each of these members is a stable ref/callback).
  // Aliased ones are used inside effects/callbacks that must depend on the
  // stable member rather than on the whole `engine` object.
  const {
    audioRef,
    currentIdRef,
    playingRef,
    lastRenderedProgressRef,
    setPlayingState,
    setProgress,
    setRemoteSeekRequest,
    setCurrentTrackId,
  } = engine;
  const { stopAllPlayback: engineStopAllPlayback } = engine;
  const { loadTrack } = engine;
  const engineResetPlaybackSlots = engine.resetPlaybackSlots;
  const engineSetMode = engine.setMode;
  const engineSeek = engine.seek;
  const engineSetVolume = engine.setVolume;
  const engineSetPlaybackRate = engine.setPlaybackRate;

  useEffect(() => {
    return () => {
      void stopAppLock();
      // Browser-preview tracks are backed by object URLs that keep their blob
      // pinned until revoked; releasing them on unmount stops the dev-mode
      // library from growing monotonically in memory.
      revokeBrowserTrackUrls(library.browserTracksRef.current);
    };
    // Mount-only teardown; the ref is read at cleanup time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTrackRemovedFromPlayback = useCallback(
    (trackId: string) => {
      if (currentIdRef.current !== trackId) return;
      currentIdRef.current = null;
      setCurrentTrackId(null);
      // Unload, don't just pause: `pause()` left the file in the element, so
      // the next Space press took `togglePlay`'s `audio.paused` branch and
      // resumed the DELETED track while the UI showed no track at all.
      engineResetPlaybackSlots();
      setPlayingState(false);
    },
    // PERF: depend on the individual STABLE engine members. `engine` is a
    // fresh object literal every render, and this callback reaches
    // `useTrackLibrary` -> `removeTrack` -> App's `handleRemoveTrack` ->
    // `memo(HubPanel)`, so an unstable identity re-rendered the whole hub once
    // per second.
    [currentIdRef, engineResetPlaybackSlots, setCurrentTrackId, setPlayingState],
  );

  const library = useTrackLibrary({
    profileStoreRef,
    activeProfileIdRef,
    commitProfileStore,
    loadTrack,
    currentIdRef,
    onTrackRemovedFromPlayback: handleTrackRemovedFromPlayback,
  });
  const { setError: librarySetError } = library;
  // PERF: stable aliases of `useTrackLibrary` members. `library` itself is a
  // fresh object literal on every render, so depending on it gave every
  // callback below a new identity each commit.
  const libraryTracksRef = library.tracksRef;
  const libraryRefresh = library.refresh;
  const libraryAdoptRemoteTrack = library.adoptRemoteTrack;
  const librarySwitchActiveProfile = library.switchActiveProfile;

  const playbackQueueRef = useRef<PlaybackQueue>({ kind: "all" });
  const [playbackQueue, setPlaybackQueueState] = useState<PlaybackQueue>({
    kind: "all",
  });

  const [timerSettingsOpen, setTimerSettingsOpen] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);

  // Shuffle (losowe odtwarzanie): when enabled, "next" and auto-advance pick
  // a random track from the active queue instead of the following one.
  const [shuffleEnabled, setShuffleEnabled] = useState(() =>
    loadShuffleEnabled(),
  );
  const shuffleEnabledRef = useRef(shuffleEnabled);

  const toggleShuffle = useCallback(() => {
    // Keep the updater PURE: React may invoke it more than once (StrictMode
    // double-invoke, discarded renders), so the ref write and the
    // localStorage write belong in an effect, not inside the updater.
    setShuffleEnabled((previous) => !previous);
  }, []);

  useEffect(() => {
    shuffleEnabledRef.current = shuffleEnabled;
    saveShuffleEnabled(shuffleEnabled);
  }, [shuffleEnabled]);

  const openHub = useCallback(() => {
    setHubOpen(true);
  }, []);

  const engineSetError = engine.setError;

  /**
   * The message currently on screen. Lets `playQueue` retire ONLY its own
   * "no tracks in this queue" notice on a successful retry, instead of
   * wiping unrelated errors (e.g. the "already in the library" import notice
   * set moments earlier by the same session).
   */
  const transientErrorRef = useRef<string | null>(null);

  /**
   * Reports an error to the single rendered toast slot. The rendered `error` is
   * `engine.error ?? library.error`, and only `library.setError` used to be
   * wired to the toast's close button — so a single unplayable file set
   * `engine.error` once and the toast could never be dismissed again, while
   * hiding all subsequent errors. Writing to BOTH stores (rather than clearing
   * both) keeps every reporter visible and still leaves the toast dismissable.
   */
  const setError = useCallback(
    (message?: string | null) => {
      const next = message ?? null;
      transientErrorRef.current = next;
      engineSetError(next);
      librarySetError(next);
    },
    [engineSetError, librarySetError],
  );

  /** Dismisses the toast. Separate from `setError` so a passing argument is
   *  never mistaken for a request to clear, nor a request to report. */
  const clearError = useCallback(() => {
    transientErrorRef.current = null;
    engineSetError(null);
    librarySetError(null);
  }, [engineSetError, librarySetError]);

  const favoritesOnly = playbackQueue.kind === "favorites";

  const currentIndex = useMemo(
    () => findTrackIndex(library.tracks, engine.currentTrackId),
    [library.tracks, engine.currentTrackId],
  );
  const currentTrack = currentIndex >= 0 ? library.tracks[currentIndex] : null;
  const currentTrackRef = useRef<Track | null>(currentTrack);
  currentTrackRef.current = currentTrack;

  // "Today" must be re-evaluated as the clock crosses midnight; see
  // useTodayDate for why a store-only memo was not enough.
  const todayStr = useTodayDate();

  // Compute INSIDE the memo: getTodayStats/calculateStreak previously ran on
  // every render (calculateStreak walks the streak day by day, allocating a
  // date string per step) even though their only input is the store.
  const analyticsSummary = useMemo(() => {
    const todayStats = getTodayStats(analyticsStore, todayStr);
    const streakDays = calculateStreak(analyticsStore, todayStr);
    return {
      todaySummary: formatDailyFocusSummary(
        todayStats.focusTimeSeconds,
        todayStats.sessionsCount,
      ),
      streakDays,
      todaySeconds: todayStats.focusTimeSeconds,
      todaySessions: todayStats.sessionsCount,
    };
  }, [analyticsStore, todayStr]);

  const filterTracksForQueue = useCallback(
    (queue: PlaybackQueue) => {
      if (queue.kind === "favorites") {
        // PERF: Set lookup instead of includes per track.
        const favoriteIds = new Set(favoriteTrackIdsRef.current);
        return libraryTracksRef.current.filter((track) =>
          favoriteIds.has(track.id),
        );
      }
      if (queue.kind === "recent") {
        return [...libraryTracksRef.current].reverse();
      }
      if (queue.kind === "genre") {
        return libraryTracksRef.current.filter((track) => {
          const category = getTrackCategory(track);
          return queue.category === null
            ? !category
            : category === queue.category;
        });
      }
      if (queue.kind === "playlist") {
        const dummyTrack =
          libraryTracksRef.current.find(
            (track) => track.providerId === queue.playlistId &&
              (track.providerKind === "playlist" || track.providerKind === "album"),
          ) ??
          libraryTracksRef.current.find(
            (track) =>
              track.playlistId === queue.playlistId ||
              track.providerId === queue.playlistId,
          ) ??
          ({
            id: `playlist:${queue.playlistId}`,
            playlistId: queue.playlistId,
            providerKind: "playlist",
            providerId: queue.playlistId,
          } as Track);
        const resolved = resolvePlaylistTracks(dummyTrack, libraryTracksRef.current);
        return resolved.length > 0 ? resolved : libraryTracksRef.current;
      }
      return libraryTracksRef.current;
    },
    [favoriteTrackIdsRef, libraryTracksRef],
  );

  const getPlaybackTracks = useCallback(
    () => filterTracksForQueue(playbackQueueRef.current),
    [filterTracksForQueue],
  );

  // Depend on the resolved theme (a primitive), not on the whole profileStore
  // and not on `engine` — both are new references on every render, so this
  // effect used to re-run and re-dispatch setMode on every commit.
  const activeProfileTheme = useMemo(
    () =>
      profileStore.profiles.find(
        (profile) => profile.id === profileStore.activeProfileId,
      )?.theme ?? "deep",
    [profileStore],
  );

  useEffect(() => {
    engineSetMode(activeProfileTheme);
  }, [activeProfileTheme, engineSetMode]);

  // Element creation, playback listeners and near-end auto-crossfade live in
  // useAudioPlaybackEngine now. Here we only restore persisted settings and
  // kick off the initial library load.
  useEffect(() => {
    let mounted = true;
    const snapshot = loadPlayerSnapshot();
    if (typeof snapshot.volume === "number") {
      // Use the engine's setter (not the raw state setter) so the shared
      // `volumeRef` is primed synchronously — the timer's ducking-restore path
      // reads it live.
      engineSetVolume(Math.min(1, Math.max(0, snapshot.volume)));
      const restoredAudio = audioRef.current;
      if (restoredAudio) {
        restoredAudio.volume = Math.min(1, Math.max(0, snapshot.volume));
      }
    }
    if (typeof snapshot.playbackRate === "number") {
      engineSetPlaybackRate(
        Math.min(2.0, Math.max(0.5, snapshot.playbackRate)),
      );
    }
    if (typeof snapshot.shuffleEnabled === "boolean") {
      shuffleEnabledRef.current = snapshot.shuffleEnabled;
      setShuffleEnabled(snapshot.shuffleEnabled);
    }
    if (typeof snapshot.repeatEnabled === "boolean") {
      repeatEnabledRef.current = snapshot.repeatEnabled;
      setRepeatEnabled(snapshot.repeatEnabled);
    }
    if (snapshot.timerSettings !== undefined) {
      const restoredSettings = normalizeTimerSettings({
        ...snapshot.timerSettings,
      });
      timerSettingsRef.current = restoredSettings;
      setTimerSettings(restoredSettings);
      lastAnnouncedPhaseRef.current = {
        kind: restoredSettings.kind,
        phase:
          restoredSettings.kind === "intervals"
            ? getIntervalPhase(0, restoredSettings).phase
            : null,
        cycleIndex: restoredSettings.kind === "intervals" ? 0 : null,
      };
    } else if (snapshot.durationPreset === "infinity") {
      const restoredSettings = normalizeTimerSettings({
        ...DEFAULT_TIMER_SETTINGS,
        kind: "infinite",
        durationMinutes: null,
      });
      timerSettingsRef.current = restoredSettings;
      setTimerSettings(restoredSettings);
      lastAnnouncedPhaseRef.current = {
        kind: "infinite",
        phase: null,
        cycleIndex: null,
      };
    } else if (typeof snapshot.durationPreset === "number") {
      const restoredSettings = normalizeTimerSettings({
        ...DEFAULT_TIMER_SETTINGS,
        durationMinutes: snapshot.durationPreset,
      });
      timerSettingsRef.current = restoredSettings;
      setTimerSettings(restoredSettings);
      lastAnnouncedPhaseRef.current = {
        kind: restoredSettings.kind,
        phase:
          restoredSettings.kind === "intervals"
            ? getIntervalPhase(0, restoredSettings).phase
            : null,
        cycleIndex: restoredSettings.kind === "intervals" ? 0 : null,
      };
    }

    (async () => {
      try {
        if (runningInTauri) {
          await invoke("ensure_music_dir");
        }
        const listed = await libraryRefresh();
        if (!mounted) return;
        const preferred =
          typeof snapshot.currentTrackId === "string"
            ? listed.find((track) => track.id === snapshot.currentTrackId)
            : listed[0];
        if (preferred) {
          await loadTrack(preferred, false);
        }
      } catch (err) {
        if (!mounted) return;
        librarySetError(err instanceof Error ? err.message : String(err));
      } finally {
        if (mounted) engine.setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
    // Mount-only by design; every value it needs is a stable ref/callback or
    // reached through one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the engine's auto-advance resolver fresh every render (cheap ref
  // write) so near-end crossfade always follows the active playback queue.
  useEffect(() => {
    engine.resolveAutoNextRef.current = () => {
      const list = filterTracksForQueue(playbackQueueRef.current);
      if (repeatEnabledRef.current && currentIdRef.current) {
        const current =
          list.find((t) => t.id === currentIdRef.current) ??
          library.tracksRef.current.find((t) => t.id === currentIdRef.current);
        if (current) return current;
      }
      const index = findTrackIndex(list, currentIdRef.current);
      const next = shuffleEnabledRef.current
        ? pickRandomTrackIndex(index, list.length)
        : nextTrackIndex(index, list.length);
      return next >= 0 ? list[next] : null;
    };
  });

  useEffect(() => {
    if (!engine.ready) return;
    savePlayerSnapshot({
      currentTrackId: engine.currentTrackId,
      volume: engine.volume,
      mode: engine.mode,
      durationPreset:
        timerSettings.kind === "infinite"
          ? "infinity"
          : timerSettings.durationMinutes === 15 ||
              timerSettings.durationMinutes === 25 ||
              timerSettings.durationMinutes === 30 ||
              timerSettings.durationMinutes === 40 ||
              timerSettings.durationMinutes === 45 ||
              timerSettings.durationMinutes === 50 ||
              timerSettings.durationMinutes === 60 ||
              timerSettings.durationMinutes === 120
            ? timerSettings.durationMinutes
            : 60,
      timerSettings,
      playbackRate: engine.playbackRate,
      shuffleEnabled,
      repeatEnabled,
    });
  }, [
    engine.ready,
    engine.currentTrackId,
    engine.volume,
    engine.mode,
    timerSettings,
    engine.playbackRate,
    shuffleEnabled,
    repeatEnabled,
  ]);

  const syncTimerClock = useCallback(() => {
    const nowMs = Date.now();
    const shouldAdvance =
      sessionStartedRef.current &&
      (!timerSettingsRef.current.pauseWhenMusicPaused || playingRef.current);

    if (shouldAdvance) {
      startTimerClock(timerClockRef.current, nowMs);
    } else {
      pauseTimerClock(timerClockRef.current, nowMs);
    }
  }, [playingRef, sessionStartedRef, timerClockRef, timerSettingsRef]);

  useEffect(() => {
    syncTimerClock();
  }, [engine.isPlaying, sessionStarted, syncTimerClock, timerSettings]);

  /* ---- Discord Rich Presence ------------------------------------------ */
  /* The whole `discord.ts` module existed but nothing ever CALLED it, so
     `TimerSettings.discordRpcEnabled` (default: true) was a dead toggle: the
     Rust side registered `update_discord_presence` and linked
     `discord-rich-presence`, and the user's Discord profile never changed.
     Presence is now pushed from the same 500 ms heartbeat that drives the
     timer, throttled so the IPC is not spammed twice a second. */
  const lastDiscordPushRef = useRef<number | null>(null);

  /**
   * Push the current presence to Discord.
   *
   * @param force Bypass the throttle. Required for STATE TRANSITIONS
   * (session started / paused / completed): those are rare and must never be
   * swallowed by the rate limit, or Discord keeps displaying the previous
   * state until the next natural tick — up to 15 s of "Focusing" after the
   * session had already ended.
   */
  const pushDiscordPresence = useCallback(
    (elapsedMs: number, force = false) => {
      const settings = timerSettingsRef.current;
      if (!settings.discordRpcEnabled) return;

      const payload = buildDiscordPresencePayload({
        isPlaying: playingRef.current && sessionStartedRef.current,
        isPaused: !playingRef.current && sessionStartedRef.current,
        elapsedMs,
        settings,
        currentTrack: currentTrackRef.current,
      });
      // Guard BEFORE consuming the throttle window, so a disabled/null payload
      // cannot swallow the next legitimate push.
      if (!payload) return;

      const nowMs = Date.now();
      // Discord does not need sub-second resolution; 15s keeps the countdown
      // visually honest while cutting the IPC rate by ~30x.
      const previous = lastDiscordPushRef.current;
      if (
        !force &&
        previous !== null &&
        nowMs - previous < DISCORD_PRESENCE_THROTTLE_MS
      ) {
        return;
      }
      lastDiscordPushRef.current = nowMs;

      void sendDiscordPresenceUpdate(payload);
    },
    [playingRef, sessionStartedRef, timerSettingsRef],
  );

  // React to session state transitions immediately, off the throttled path.
  // Without this, starting a session could leave Discord on "Ready to focus"
  // for up to 15 s, and pausing could leave it counting down.
  useEffect(() => {
    pushDiscordPresence(
      elapsedSecondsFromMs(readTimerElapsedMs(timerClockRef.current, Date.now())),
      true,
    );
  }, [engine.isPlaying, sessionStarted, pushDiscordPresence, timerClockRef]);

  // Leaving the app must clear the presence, otherwise Discord keeps showing a
  // stale "Focusing" state after FocusFlow is gone.
  useEffect(() => {
    return () => {
      lastDiscordPushRef.current = null;
      void sendDiscordPresenceClear();
    };
  }, []);

  useEffect(() => {
    const tick = () => {
      const nowMs = Date.now();
      const settings = timerSettingsRef.current;
      const shouldAdvance =
        sessionStartedRef.current &&
        (!settings.pauseWhenMusicPaused || playingRef.current);

      const isFocusing = playingRef.current || sessionStartedRef.current;

      if (!shouldAdvance) {
        pauseTimerClock(timerClockRef.current, nowMs);
      } else {
        startTimerClock(timerClockRef.current, nowMs);
      }

      const isEligible = isFocusAnalyticsEligible(settings);
      const canTrackStats = shouldAdvance && isFocusing && isEligible;

      if (!canTrackStats) {
        resetAnalyticsTick();
      } else {
        const elapsedMs = readTimerElapsedMs(timerClockRef.current, nowMs);
        const isWorkPhase =
          settings.kind !== "intervals" ||
          getIntervalPhase(elapsedMs, settings).phase === "work";
        trackFocusTick(nowMs, isWorkPhase);
      }

      // Presence first, and UNCONDITIONALLY, before the `shouldAdvance` guard.
      //
      // Placing it after the guard left every paused/idle state unreported: with
      // `pauseWhenMusicPaused` on by default, pausing the music froze the clock,
      // `shouldAdvance` went false, and the early return below skipped the push
      // — so Discord kept showing "Focusing" with a live countdown, and the
      // `isPaused` branches in `discord.ts` were unreachable.
      const elapsedMs = readTimerElapsedMs(timerClockRef.current, nowMs);
      pushDiscordPresence(elapsedMs);

      if (!shouldAdvance) {
        const pausedElapsed = elapsedSecondsFromMs(elapsedMs);
        setElapsed((value) => (value === pausedElapsed ? value : pausedElapsed));
        return;
      }

      const limitMs = timerLimitMs(settings);

      if (limitMs !== null && elapsedMs >= limitMs) {
        timerClockRef.current.elapsedMs = limitMs;
        timerClockRef.current.startedAtMs = null;
        setElapsed(elapsedSecondsFromMs(limitMs));
        // Stop BOTH crossfade slots, not just the incoming one, otherwise the
        // outgoing track keeps playing (and keeps fading) after the session
        // is already over.
        engineStopAllPlayback();
        setSessionActive(false);
        // The session is over: force a push so Discord drops its live countdown
        // instead of leaving "Session in progress" on display. `setSessionActive`
        // writes the ref synchronously, so this reads the real final state.
        pushDiscordPresence(elapsedMs, true);
        const baseline = lastAnnouncedPhaseRef.current;
        if (baseline.kind !== "timer" || baseline.phase !== "complete") {
          lastAnnouncedPhaseRef.current = {
            kind: "timer",
            phase: "complete",
            cycleIndex: null,
          };
          if (isEligible) {
            recordSessionCompletion();
          }
          announceTimerCue("complete", settings);
        }
        updateTimerSettings({
          ...settings,
          goal: "",
          miniGoals: [],
        });
        return;
      }

      if (settings.kind === "intervals") {
        const phaseState = getIntervalPhase(elapsedMs, settings);
        const baseline = lastAnnouncedPhaseRef.current;
        const phaseChanged =
          baseline.kind !== "intervals" ||
          baseline.phase !== phaseState.phase ||
          baseline.cycleIndex !== phaseState.cycleIndex;
        if (phaseChanged) {
          const isInitialBaseline =
            baseline.kind !== "intervals" || baseline.phase === null;
          lastAnnouncedPhaseRef.current = {
            kind: "intervals",
            phase: phaseState.phase,
            cycleIndex: phaseState.cycleIndex,
          };
          if (!isInitialBaseline) {
            if (baseline.phase === "work" && isEligible) {
              recordSessionCompletion();
            }
            announceTimerCue(
              phaseState.phase,
              settings,
              phaseState.cycleIndex,
            );
          }
        }
      }

      // Presence is refreshed on EVERY tick, not only the advancing ones: it
      // derives playing/paused from the refs, so it must also update while the
      // clock is PAUSED — the common case, since `pauseWhenMusicPaused` defaults
      // to true — and right after a session completes.
      pushDiscordPresence(elapsedMs);

      const nextElapsed = elapsedSecondsFromMs(elapsedMs);
      setElapsed((value) => (value === nextElapsed ? value : nextElapsed));
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
    // PERF: every dep here must be STABLE. This effect installs the 500 ms
    // focus-timer heartbeat, so an unstable dep tore the interval down and
    // re-ran `tick()` synchronously on every single commit — twice a second
    // while a session runs. `announceTimerCue` used to be the culprit: it
    // depended on inline `getAudioElement`/`getVolume` arrows and therefore got
    // a new identity on every render.
  }, [
    announceTimerCue,
    engineStopAllPlayback,
    lastAnnouncedPhaseRef,
    playingRef,
    recordSessionCompletion,
    resetAnalyticsTick,
    sessionStartedRef,
    setElapsed,
    pushDiscordPresence,
    sessionStartedRef,
    setSessionActive,
    timerClockRef,
    timerSettingsRef,
    trackFocusTick,
  ]);

  // PERF: depend on the specific stable engine refs/callbacks instead of the
  // whole `engine` object (a fresh literal every render). Depending on `engine`
  // made these callbacks change identity ~3x/second during playback, which
  // defeated every memo() below and re-rendered the entire tree per tick.
  const selectTrack = useCallback(
    async (trackId: string, autoplay = true) => {
      let track = libraryTracksRef.current.find((item) => item.id === trackId);
      if (!track) {
        const activeTrack = libraryTracksRef.current.find(
          (item) => item.id === currentIdRef.current,
        );
        const resolved = resolvePlaylistTracks(
          activeTrack ?? null,
          libraryTracksRef.current,
        );
        track = resolved.find((item) => item.id === trackId);
        if (track) {
          // Persist + profile the discovered track. Pushing it into `tracks`
          // alone meant the next refresh/import/hydration rebuilt the view
          // from its sources and the track disappeared again.
          await libraryAdoptRemoteTrack(track);
        }
      }
      if (!track) return;
      await loadTrack(track, autoplay);
    },
    // PERF: stable members only — `library` is a fresh object literal on every
    // render, and `selectTrack` feeds App's `handleSelectTrack` straight into
    // `memo(PlaylistTracksModal)`.
    [currentIdRef, libraryAdoptRemoteTrack, libraryTracksRef, loadTrack],
  );

  /**
   * The live elapsed seconds, read straight from the timer clock.
   *
   * `togglePlay` used to depend on the `elapsed` STATE, which changes once per
   * second — so `togglePlay` (and therefore App's `handleTogglePlay`, handed to
   * `memo(PlaybackControls)`) got a new identity every second and defeated the
   * memo. The clock is the source of truth behind that state anyway, so reading
   * it directly is both fresher and free of dependencies.
   */
  const elapsedSecondsNow = useCallback(
    () => elapsedSecondsFromMs(readTimerElapsedMs(timerClockRef.current, Date.now())),
    [timerClockRef],
  );

  /** True when a finite `timer` session already ran to completion. */
  const timerFinished = useCallback(
    () =>
      timerSettingsRef.current.kind === "timer" &&
      timerSettingsRef.current.durationMinutes !== null &&
      elapsedSecondsNow() >=
        timerSettingsRef.current.durationMinutes * 60,
    [elapsedSecondsNow, timerSettingsRef],
  );

  const queueLoadRef = useRef(0);
  const loadFromQueue = useCallback(async (track: Track, autoplay: boolean, fade?: "manual") => {
    const request = ++queueLoadRef.current;
    if (track.source === "spotify" && !libraryTracksRef.current.some((item) => item.id === track.id)) {
      const previous = currentIdRef.current;
      const queue = playbackQueueRef.current;
      await libraryAdoptRemoteTrack(track);
      if (request !== queueLoadRef.current || previous !== currentIdRef.current || queue !== playbackQueueRef.current) return;
      if (!libraryTracksRef.current.some((item) => item.id === track.id)) return;
    }
    await loadTrack(track, autoplay, fade);
  }, [currentIdRef, libraryAdoptRemoteTrack, libraryTracksRef, loadTrack]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    const activeTrack = libraryTracksRef.current.find(
      (track) => track.id === currentIdRef.current,
    );

    if (!currentIdRef.current) {
      const queue = getPlaybackTracks();
      if (queue.length === 0) {
        openHub();
        librarySetError(
          playbackQueueRef.current.kind === "favorites"
            ? "Add a favorite to start this queue."
            : "Add music to begin.",
        );
        return;
      }
      await loadFromQueue(queue[0], true);
      return;
    }

    if (isRemoteTrack(activeTrack)) {
      if (playingRef.current) {
        setPlayingState(false);
        return;
      }

      if (
        (!sessionStartedRef.current || timerFinished()) &&
        !timerSettingsRef.current.goal.trim()
      ) {
        librarySetError("Wpisz cel, aby uruchomić timer.");
        return;
      }

      if (timerFinished()) {
        resetTimerClock(timerClockRef.current);
        setElapsed(0);
      }
      setPlayingState(true);
      startSession();
      return;
    }

    if (audio.paused) {
      if (
        (!sessionStartedRef.current || timerFinished()) &&
        !timerSettingsRef.current.goal.trim()
      ) {
        librarySetError("Wpisz cel, aby uruchomić timer.");
        return;
      }

      try {
        if (timerFinished()) {
          resetTimerClock(timerClockRef.current);
          setElapsed(0);
        }
        await audio.play();
        startSession();
      } catch (err) {
        librarySetError(err instanceof Error ? err.message : String(err));
      }
    } else {
      audio.pause();
    }
  }, [
    audioRef,
    currentIdRef,
    getPlaybackTracks,
    librarySetError,
    libraryTracksRef,
    loadFromQueue,
    openHub,
    playingRef,
    setElapsed,
    setPlayingState,
    startSession,
    timerClockRef,
    timerFinished,
  ]);

  const playNext = useCallback(
    async (forceAutoplay = false) => {
      const list = getPlaybackTracks();
      const index = findTrackIndex(list, currentIdRef.current);
      const next = shuffleEnabledRef.current
        ? pickRandomTrackIndex(index, list.length)
        : nextTrackIndex(index, list.length);
      if (next >= 0) {
        await loadFromQueue(
          list[next],
          forceAutoplay || playingRef.current || index < 0,
          "manual",
        );
      }
    },
    [currentIdRef, getPlaybackTracks, loadFromQueue, playingRef],
  );

  const playPrevious = useCallback(async () => {
    const audio = audioRef.current;
    const activeTrack = library.tracksRef.current.find(
      (track) => track.id === currentIdRef.current,
    );
    if (isRemoteTrack(activeTrack) && lastRenderedProgressRef.current > 3) {
      setRemoteSeekRequest({
        value: 0,
        token: Date.now() + Math.random(),
      });
      setProgress(0);
      return;
    }
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      lastRenderedProgressRef.current = 0;
      setProgress(0);
      return;
    }
    const list = getPlaybackTracks();
    const index = findTrackIndex(list, currentIdRef.current);
    const prev = previousTrackIndex(index, list.length);
    if (prev >= 0) {
      await loadFromQueue(list[prev], playingRef.current, "manual");
    }
  }, [
    audioRef,
    currentIdRef,
    getPlaybackTracks,
    lastRenderedProgressRef,
    library.tracksRef,
    loadFromQueue,
    playingRef,
    setProgress,
    setRemoteSeekRequest,
  ]);

  const playQueue = useCallback(
    (queue: PlaybackQueue, trackId: string | null = null) => {
      const list = filterTracksForQueue(queue);
      playbackQueueRef.current = queue;
      setPlaybackQueueState(queue);

      if (list.length === 0) {
        audioRef.current?.pause();
        setPlayingState(false);
        setSessionActive(false);
        setError(
          queue.kind === "favorites"
            ? "Favorite a track to build this queue."
            : "No tracks in this queue.",
        );
        return;
      }

      const selectedTrack =
        (queue.kind === "playlist" && trackId
          ? libraryTracksRef.current.find((track) =>
              track.id === trackId && track.source === "spotify" && track.providerId === queue.playlistId)
          : null) ??
        (trackId ? list.find((track) => track.id === trackId) : null) ??
        list[0];
      // Retire ONLY this function's own "no tracks in this queue" notice on a
      // successful retry. A blanket `clearError()` here also erased unrelated
      // notices the user had just earned (import / playback failures).
      const current = transientErrorRef.current;
      if (current !== null && QUEUE_MESSAGES.includes(current as (typeof QUEUE_MESSAGES)[number])) {
        clearError();
      }
      void loadFromQueue(selectedTrack, true, "manual");
    },
    [
      audioRef,
      clearError,
      filterTracksForQueue,
      libraryTracksRef,
      loadFromQueue,
      setError,
      setPlayingState,
      setSessionActive,
    ],
  );

  const setFavoritesQueue = useCallback(
    (enabled: boolean) => {
      const nextQueue: PlaybackQueue = enabled
        ? { kind: "favorites" }
        : { kind: "all" };
      playbackQueueRef.current = nextQueue;
      setPlaybackQueueState(nextQueue);
      if (!enabled) return;

      const firstFavorite = library.tracksRef.current.find((track) =>
        favoriteTrackIdsRef.current.includes(track.id),
      );
      if (!firstFavorite) {
        audioRef.current?.pause();
        setPlayingState(false);
        setSessionActive(false);
        setError("Favorite a track to build this queue.");
        return;
      }

      const current = library.tracksRef.current.find(
        (track) => track.id === currentIdRef.current,
      );
      if (!current || !favoriteTrackIdsRef.current.includes(current.id)) {
        void loadTrack(firstFavorite, playingRef.current, "manual");
      }
    },
    [
      audioRef,
      currentIdRef,
      favoriteTrackIdsRef,
      library.tracksRef,
      loadTrack,
      playingRef,
      setError,
      setPlayingState,
      setSessionActive,
    ],
  );

  const onRemoteEnded = useCallback(() => {
    if (repeatEnabledRef.current) {
      const activeTrack = library.tracksRef.current.find(
        (t) => t.id === currentIdRef.current,
      );
      if (activeTrack) {
        void loadTrack(activeTrack, true, "manual");
        engineSeek(0, library.tracksRef.current);
        return;
      }
    }
    void playNext(true);
  }, [currentIdRef, engineSeek, library.tracksRef, loadTrack, playNext, repeatEnabledRef]);

  const onRemoteTrackChange = useCallback(
    (info: RemoteTrackInfo) => {
      const list = library.tracksRef.current;
      let target = list.find(
        (t) =>
          (info.videoId &&
            (t.videoId === info.videoId || t.id === `youtube:${info.videoId}`)) ||
          (info.uri &&
            (t.id === info.uri ||
              t.url?.includes(info.uri) ||
              t.providerId === info.uri.split(":").pop())),
      );

      const activeTrack = list.find((t) => t.id === currentIdRef.current);
      const playlistId =
        activeTrack?.playlistId ||
        (activeTrack?.providerKind === "playlist"
          ? activeTrack.providerId
          : undefined);

      if (!target && playlistId) {
        const resolved = resolvePlaylistTracks(activeTrack ?? null, list);
        target = resolved.find(
          (t) =>
            (info.videoId &&
              (t.videoId === info.videoId ||
                t.id === `youtube:${info.videoId}`)) ||
            (info.uri && (t.id === info.uri || t.url?.includes(info.uri))),
        );
        if (target) {
          // Persist + profile it (see adoptRemoteTrack): adding to the derived
          // view alone was undone by the next refresh/hydration pass.
          void library.adoptRemoteTrack(target);
        }
      }

      if (!target && info.videoId) {
        const vid = info.videoId;
        const title = info.title || `YouTube · ${vid}`;
        const author = info.author || "YouTube";
        const trackUrl = playlistId
          ? `https://www.youtube.com/watch?v=${vid}&list=${playlistId}`
          : `https://www.youtube.com/watch?v=${vid}`;
        const dynamicTrack: Track = {
          id: `youtube:${vid}`,
          title,
          filename: title,
          path: trackUrl,
          url: trackUrl,
          videoId: vid,
          playlistId,
          playlistTitle: activeTrack?.playlistTitle || activeTrack?.title,
          author,
          thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          source: "youtube",
          extension: "youtube",
          providerId: vid,
          providerKind: "video",
        };
        target = dynamicTrack;
        // Persist + profile the auto-advanced track; the derived-view insert
        // it replaces was wiped by the next refresh/import/hydration pass.
        void library.adoptRemoteTrack(dynamicTrack);
      }

      if (target && target.id !== currentIdRef.current) {
        currentIdRef.current = target.id;
        setCurrentTrackId(target.id);
      }
    },
    // PERF: stable members only, see `selectTrack` above.
    [currentIdRef, libraryAdoptRemoteTrack, libraryTracksRef, setCurrentTrackId],
  );
  const currentPhase = useMemo(() => {
    if (timerSettings.kind !== "intervals") return undefined;
    const elapsedMs = elapsed * 1000;
    return getIntervalPhase(elapsedMs, timerSettings).phase;
  }, [elapsed, timerSettings]);

  const timerLabel = useMemo(() => {
    const elapsedMs = elapsed * 1000;

    if (timerSettings.kind === "infinite") {
      const s = Math.floor(elapsed);
      const m = Math.floor(s / 60);
      return `${m.toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
    }

    if (timerSettings.kind === "intervals") {
      const phaseState = getIntervalPhase(elapsedMs, timerSettings);
      const s = Math.ceil(phaseState.phaseRemainingMs / 1000);
      const m = Math.floor(s / 60);
      return `${m.toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
    }

    const durationMinutes = timerSettings.durationMinutes ?? 60;
    const totalMs = durationMinutes * 60 * 1000;
    const remainingMs = Math.max(0, totalMs - elapsedMs);
    const s = Math.ceil(remainingMs / 1000);
    const m = Math.floor(s / 60);
    return `${m.toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
  }, [elapsed, timerSettings]);

  /**
   * True during the last minute of a FINITE session. Drives the warm halo on
   * the countdown (`styles.css: .is-timer-final-minute`).
   *
   * The rule existed in CSS but nothing ever added the class, so the feature
   * had been silently dead. It has to be computed here rather than in
   * FocusPlayer because only this hook has the numeric remaining time —
   * `timerLabel` is a pre-formatted "MM:SS" string.
   *
   * Infinite mode never has a final minute, and a session that has not started
   * (elapsed === 0) is not "in its final minute" either: for a 60-minute timer
   * remaining is exactly 60 min, but for a 1-minute timer elapsed 0 would
   * otherwise light the halo immediately.
   */
  const isTimerFinalMinute = useMemo(() => {
    if (timerSettings.kind === "infinite") return false;
    if (elapsed <= 0) return false;
    const elapsedMs = elapsed * 1000;
    if (timerSettings.kind === "intervals") {
      const { phaseRemainingMs, phaseDurationMs } = getIntervalPhase(
        elapsedMs,
        timerSettings,
      );
      // `phaseDurationMs > phaseRemainingMs` is the "the phase has actually
      // started" test. Without it a one-minute phase (a 1-minute break, or a
      // 1-minute work block) reports exactly 60 000 ms remaining at its very
      // first tick and would light the halo the moment the phase began.
      return (
        phaseRemainingMs > 0 &&
        phaseRemainingMs <= 60_000 &&
        phaseDurationMs > phaseRemainingMs
      );
    }
    const remainingMs = Math.max(
      0,
      (timerSettings.durationMinutes ?? 60) * 60_000 - elapsedMs,
    );
    return remainingMs > 0 && remainingMs <= 60_000;
  }, [elapsed, timerSettings]);


  const seek = useCallback(
    (value: number) => {
      engineSeek(value, library.tracks);
    },
    // PERF: stable members only; `library.tracks` is state, so this identity
    // only changes when the visible library actually changes.
    [engineSeek, library.tracks],
  );

  const updateTimerSettings = useCallback(
    (next: TimerSettings) => {
      const normalized = normalizeTimerSettings(next);
      timerSettingsRef.current = normalized;
      setTimerSettings(normalized);

      const elapsedMs = readTimerElapsedMs(timerClockRef.current, Date.now());
      lastAnnouncedPhaseRef.current = {
        kind: normalized.kind,
        phase:
          normalized.kind === "intervals"
            ? getIntervalPhase(elapsedMs, normalized).phase
            : null,
        cycleIndex:
          normalized.kind === "intervals"
            ? getIntervalPhase(elapsedMs, normalized).cycleIndex
            : null,
      };
    },
    [lastAnnouncedPhaseRef, setTimerSettings, timerSettingsRef],
  );

  const resetSession = useCallback(() => {
    resetTimerClock(timerClockRef.current);
    setElapsed(0);
    // Reset cue baseline so the next tick re-announces the current phase
    // instead of treating it as already announced (skipped cue after reset).
    const current = timerSettingsRef.current;
    lastAnnouncedPhaseRef.current = {
      kind: current.kind,
      phase:
        current.kind === "intervals"
          ? getIntervalPhase(0, current).phase
          : null,
      cycleIndex: current.kind === "intervals" ? 0 : null,
    };
    // Route through updateTimerSettings so `timerSettingsRef` is updated too;
    // a raw setState left the ref reporting completed mini-goals that the
    // state had just cleared.
    updateTimerSettings({
      ...current,
      goal: "",
      miniGoals: [],
      breakMiniGoals: current.breakMiniGoals
        ? resetMiniGoalProgress(current.breakMiniGoals)
        : [],
    });
  }, [setElapsed, timerClockRef, timerSettingsRef, lastAnnouncedPhaseRef, updateTimerSettings]);

  const switchProfile = useCallback(
    async (profileId: string) => {
      rawSelectProfile(profileId);
      const activeProfile = profileStoreRef.current.profiles.find(
        (profile) => profile.id === profileId,
      );
      engineSetMode(activeProfile?.theme ?? "deep");

      const listed = await librarySwitchActiveProfile(profileId);

      // Check if current track belongs to the new profile
      const isCurrentInNewProfile = listed.some(
        (t) => t.id === currentIdRef.current,
      );

      if (!isCurrentInNewProfile && listed.length > 0) {
        const nextTrack = listed[0];
        await loadTrack(nextTrack, playingRef.current, "manual");
      }
    },
    // PERF: stable members only (`engine`/`library` are per-render literals).
    [
      currentIdRef,
      engineSetMode,
      librarySwitchActiveProfile,
      loadTrack,
      playingRef,
      profileStoreRef,
      rawSelectProfile,
    ],
  );

  /**
   * Deleting the ACTIVE profile resets it to "deep-work", but the visible track
   * list was left holding the deleted profile's tracks: the header already
   * showed the new profile while the library (and the drag-order indices)
   * still referred to the old one.
   */
  const deleteProfileAndSync = useCallback(
    async (profileId: string) => {
      const wasActive = activeProfileIdRef.current === profileId;
      deleteProfile(profileId);
      if (!wasActive) return;
      const nextProfileId = profileStoreRef.current.activeProfileId;
      engineSetMode(
        profileStoreRef.current.profiles.find((p) => p.id === nextProfileId)
          ?.theme ?? "deep",
      );
      await librarySwitchActiveProfile(nextProfileId);
    },
    // PERF: `engine` and `library` are fresh object literals on every render,
    // so depending on them gave this callback a new identity each render. It
    // is passed straight into `HubPanel`'s memo comparator, so the whole hub
    // re-rendered on every timer tick. Depend on the stable members instead.
    [
      activeProfileIdRef,
      deleteProfile,
      engineSetMode,
      librarySwitchActiveProfile,
      profileStoreRef,
    ],
  );

  return {
    tracks: library.tracks,
    musicDir: library.musicDir,
    currentTrack,
    currentTrackId: engine.currentTrackId,
    profiles: profileStore.profiles,
    activeProfileId: profileStore.activeProfileId,
    analyticsSummary,
    analyticsStore,
    hubOpen,
    favoriteTrackIds,
    favoritesOnly,
    isPlaying: engine.isPlaying,
    volume: engine.volume,
    duckingMultiplier,
    progress: engine.progress,
    duration: engine.duration,
    elapsed,
    currentPhase,
    timerLabel,
    isTimerFinalMinute,
    mode: engine.mode,
    timerSettings,
    timerSettingsOpen,
    busy: library.busy,
    error: engine.error ?? library.error,
    ready: engine.ready,
    browserMode: !runningInTauri,
    setHubOpen,
    openHub,
    switchProfile,
    createProfile,
    deleteProfile: deleteProfileAndSync,
    // Must write to BOTH stores: `error` prefers engine.error, and nothing in
    // the engine ever reset it, so one bad audio file made the toast
    // undismissable and hid every later error for the whole session.
    setError,
    clearError,
    refresh: libraryRefresh,
    importTracks: library.importTracks,
    addRemoteLink: library.addRemoteLink,
    importDroppedFiles: library.dropFiles,
    removeTrack: library.removeTrack,
    moveTrackToProfile: library.moveTrackToProfile,
    reorderTracks: library.reorderTracks,
    openMusicFolder: library.openMusicFolder,
    selectTrack,
    togglePlay,
    playNext,
    playPrevious,
    seek,
    setVolume: engineSetVolume,
    playbackRate: engine.playbackRate,
    setPlaybackRate: engineSetPlaybackRate,
    shuffleEnabled,
    repeatEnabled,
    toggleShuffle,
    toggleRepeat,
    toggleFavorite,
    playQueue,
    setFavoritesOnly: setFavoritesQueue,
    remoteSeekRequest: engine.remoteSeekRequest,
    onRemoteTime: engine.onRemoteTime,
    onRemoteDuration: engine.onRemoteDuration,
    onRemotePlaying: engine.onRemotePlaying,
    onRemoteEnded,
    onRemoteError: engine.onRemoteError,
    onRemoteTrackChange,
    resetSession,
    updateTimerSettings,
    setTimerSettingsOpen,
  };
}
