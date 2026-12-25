import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stopAppLock } from "../lib/appLock";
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
import {
  elapsedSecondsFromMs,
  getIntervalPhase,
  isFocusAnalyticsEligible,
  normalizeTimerSettings,
  pauseTimerClock,
  readTimerElapsedMs,
  resetTimerClock,
  restartTargetMs,
  skipTargetMs,
  startTimerClock,
  timerLimitMs,
} from "../lib/timer";
import {
  calculateStreak,
  formatDailyFocusSummary,
  getTodayStats,
} from "../lib/analytics";
import { getTrackCategory } from "../lib/gemini";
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

  const {
    timerSettings,
    setTimerSettings,
    timerSettingsRef,
    timerClockRef,
    sessionStarted,
    sessionStartedRef,
    setSessionActive,
    elapsed,
    lastAnnouncedPhaseRef,
    duckingMultiplier,
    announceTimerCue,
    startSession,
  } = useTimerEngine({
    getAudioElement: () => engine.audioRef.current,
    getVolume: () => engine.volumeRef.current,
  });

  const runningInTauri = useMemo(() => isTauriRuntime(), []);

  const engine = useAudioPlaybackEngine({
    runningInTauri,
    startSession,
    duckingMultiplier,
  });

  // Stable per-field bindings (the engine object itself is a fresh literal
  // every render, but each of these members is a stable ref/callback).
  const {
    audioRef,
    currentIdRef,
    playingRef,
    lastRenderedProgressRef,
    progress,
    setPlayingState,
    setRemoteSeekRequest,
    setCurrentTrackId,
    setMode,
    loadTrack,
  } = engine;
  const setElapsed = elapsed.set;

  useEffect(() => {
    return () => {
      void stopAppLock();
    };
  }, []);

  const library = useTrackLibrary({
    profileStoreRef,
    activeProfileIdRef,
    commitProfileStore,
    loadTrack: engine.loadTrack,
    currentIdRef: engine.currentIdRef,
  });
  const { setTracks, tracksRef, switchActiveProfile } = library;
  // The engine reports playback errors, the library its own. Only the newest
  // message counts, and dismissing it must clear both.
  const setError = useCallback(
    (message: string | null) => {
      engine.setError(null);
      library.setError(message);
    },
    [engine.setError, library.setError],
  );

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
    setShuffleEnabled((previous) => {
      const next = !previous;
      shuffleEnabledRef.current = next;
      saveShuffleEnabled(next);
      return next;
    });
  }, []);

  const openHub = useCallback(() => {
    setHubOpen(true);
  }, []);

  const favoritesOnly = playbackQueue.kind === "favorites";

  const currentIndex = useMemo(
    () => findTrackIndex(library.tracks, engine.currentTrackId),
    [library.tracks, engine.currentTrackId],
  );
  const currentTrack = currentIndex >= 0 ? library.tracks[currentIndex] : null;

  const analyticsSummary = useMemo(() => {
    const today = getTodayStats(analyticsStore);
    return {
      todaySummary: formatDailyFocusSummary(
        today.focusTimeSeconds,
        today.sessionsCount,
      ),
      streakDays: calculateStreak(analyticsStore),
      todaySeconds: today.focusTimeSeconds,
      todaySessions: today.sessionsCount,
    };
  }, [analyticsStore]);

  const filterTracksForQueue = useCallback(
    (queue: PlaybackQueue) => {
      if (queue.kind === "favorites") {
        // PERF: Set lookup instead of includes per track.
        const favoriteIds = new Set(favoriteTrackIdsRef.current);
        return library.tracksRef.current.filter((track) =>
          favoriteIds.has(track.id),
        );
      }
      if (queue.kind === "recent") {
        return [...library.tracksRef.current].reverse();
      }
      if (queue.kind === "genre") {
        return library.tracksRef.current.filter((track) => {
          const category = getTrackCategory(track);
          return queue.category === null
            ? !category
            : category === queue.category;
        });
      }
      if (queue.kind === "playlist") {
        const dummyTrack =
          library.tracksRef.current.find(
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
        const resolved = resolvePlaylistTracks(dummyTrack, library.tracksRef.current);
        return resolved.length > 0 ? resolved : library.tracksRef.current;
      }
      return library.tracksRef.current;
    },
    [favoriteTrackIdsRef, library.tracksRef],
  );

  const getPlaybackTracks = useCallback(
    () => filterTracksForQueue(playbackQueueRef.current),
    [filterTracksForQueue],
  );

  useEffect(() => {
    const activeProfile = profileStore.profiles.find(
      (profile) => profile.id === profileStore.activeProfileId,
    );
    setMode(activeProfile?.theme ?? "deep");
  }, [profileStore, setMode]);

  // Element creation, playback listeners and near-end auto-crossfade live in
  // useAudioPlaybackEngine now. Here we only restore persisted settings and
  // kick off the initial library load.
  useEffect(() => {
    let mounted = true;
    const snapshot = loadPlayerSnapshot();
    if (typeof snapshot.volume === "number") {
      const nextVolume = Math.min(1, Math.max(0, snapshot.volume));
      engine.setVolumeState(nextVolume);
      if (engine.audioRef.current) {
        engine.audioRef.current.volume = nextVolume;
      }
    }
    if (typeof snapshot.playbackRate === "number") {
      const restoredRate = Math.min(2.0, Math.max(0.5, snapshot.playbackRate));
      engine.setPlaybackRate(restoredRate);
    }
    if (typeof snapshot.shuffleEnabled === "boolean") {
      shuffleEnabledRef.current = snapshot.shuffleEnabled;
      setShuffleEnabled(snapshot.shuffleEnabled);
    }
    if (snapshot.timerSettings !== undefined) {
      const restoredSettings = normalizeTimerSettings(snapshot.timerSettings);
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
        const listed = await library.refresh();
        if (!mounted) return;
        const preferred =
          typeof snapshot.currentTrackId === "string"
            ? listed.find((track) => track.id === snapshot.currentTrackId)
            : listed[0];
        if (preferred) {
          await engine.loadTrack(preferred, false);
        }
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (mounted) engine.setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Keep the engine's auto-advance resolver fresh every render (cheap ref
  // write) so near-end crossfade always follows the active playback queue.
  useEffect(() => {
    engine.resolveAutoNextRef.current = () => {
      const list = filterTracksForQueue(playbackQueueRef.current);
      const index = findTrackIndex(list, engine.currentIdRef.current);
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
    });
  }, [
    engine.ready,
    engine.currentTrackId,
    engine.volume,
    engine.mode,
    timerSettings,
    engine.playbackRate,
    shuffleEnabled,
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

  useEffect(() => {
    // PERF: no session, nothing to count — leave the CPU alone.
    if (!sessionStarted) return;

    const tick = () => {
      const nowMs = Date.now();
      const settings = timerSettingsRef.current;
      const shouldAdvance =
        sessionStartedRef.current &&
        (!settings.pauseWhenMusicPaused || playingRef.current);

      if (!shouldAdvance) {
        pauseTimerClock(timerClockRef.current, nowMs);
      } else {
        startTimerClock(timerClockRef.current, nowMs);
      }

      const isEligible = isFocusAnalyticsEligible(settings);
      const canTrackStats = shouldAdvance && isEligible;

      if (!canTrackStats) {
        resetAnalyticsTick();
      } else {
        const elapsedMs = readTimerElapsedMs(timerClockRef.current, nowMs);
        const isWorkPhase =
          settings.kind !== "intervals" ||
          getIntervalPhase(elapsedMs, settings).phase === "work";
        trackFocusTick(nowMs, isWorkPhase);
      }

      if (!shouldAdvance) return;

      const elapsedMs = readTimerElapsedMs(timerClockRef.current, nowMs);
      const limitMs = timerLimitMs(settings);

      if (limitMs !== null && elapsedMs >= limitMs) {
        timerClockRef.current.elapsedMs = limitMs;
        timerClockRef.current.startedAtMs = null;
        setElapsed(elapsedSecondsFromMs(limitMs));
        audioRef.current?.pause();
        setPlayingState(false);
        setSessionActive(false);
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

      setElapsed(elapsedSecondsFromMs(elapsedMs));
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => {
      window.clearInterval(timer);
      resetAnalyticsTick();
    };
  }, [
    announceTimerCue,
    audioRef,
    lastAnnouncedPhaseRef,
    playingRef,
    recordSessionCompletion,
    resetAnalyticsTick,
    setElapsed,
    setPlayingState,
    setSessionActive,
    sessionStarted,
    sessionStartedRef,
    timerClockRef,
    timerSettingsRef,
    trackFocusTick,
  ]);

  // PERF: depend on the specific stable engine refs/callbacks instead of the
  // whole `engine` object (a fresh literal every render). Depending on `engine`
  // made these callbacks change identity ~3×/second during playback, which
  // defeated every memo() below and re-rendered the entire tree per tick.
  const selectTrack = useCallback(
    async (trackId: string, autoplay = true) => {
      let track = tracksRef.current.find((item) => item.id === trackId);
      if (!track) {
        const activeTrack = tracksRef.current.find(
          (item) => item.id === currentIdRef.current,
        );
        const resolved = resolvePlaylistTracks(
          activeTrack ?? null,
          tracksRef.current,
        );
        track = resolved.find((item) => item.id === trackId);
        if (track) {
          const list = tracksRef.current;
          if (!list.some((item) => item.id === track!.id)) {
            const updated = [...list, track];
            tracksRef.current = updated;
            setTracks(updated);
          }
        }
      }
      if (!track) return;
      await loadTrack(track, autoplay);
    },
    [currentIdRef, loadTrack, setTracks, tracksRef],
  );

  const rewindFinishedTimer = useCallback(() => {
    const limitMs = timerLimitMs(timerSettingsRef.current);
    if (limitMs === null || elapsed.get() * 1000 < limitMs) return;
    resetTimerClock(timerClockRef.current);
    setElapsed(0);
  }, [elapsed, setElapsed, timerClockRef, timerSettingsRef]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    const activeTrack = library.tracksRef.current.find(
      (track) => track.id === currentIdRef.current,
    );

    if (!currentIdRef.current) {
      const queue = getPlaybackTracks();
      if (queue.length === 0) {
        openHub();
        setError(
          playbackQueueRef.current.kind === "favorites"
            ? "Dodaj utwór do ulubionych, żeby zacząć."
            : "Dodaj muzykę, żeby zacząć.",
        );
        return;
      }
      await loadTrack(queue[0], true);
      return;
    }

    if (isRemoteTrack(activeTrack)) {
      if (playingRef.current) {
        setPlayingState(false);
        return;
      }

      rewindFinishedTimer();
      setPlayingState(true);
      startSession();
      return;
    }

    if (audio.paused) {
      try {
        rewindFinishedTimer();
        await audio.play();
        startSession();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } else {
      audio.pause();
    }
  }, [
    audioRef,
    currentIdRef,
    getPlaybackTracks,
    setError,
    library.tracksRef,
    loadTrack,
    openHub,
    playingRef,
    rewindFinishedTimer,
    setPlayingState,
    startSession,
  ]);

  const playNext = useCallback(
    async (forceAutoplay = false) => {
      const list = getPlaybackTracks();
      const index = findTrackIndex(list, currentIdRef.current);
      const next = shuffleEnabledRef.current
        ? pickRandomTrackIndex(index, list.length)
        : nextTrackIndex(index, list.length);
      if (next >= 0) {
        await loadTrack(
          list[next],
          forceAutoplay || playingRef.current || index < 0,
          "manual",
        );
      }
    },
    [currentIdRef, getPlaybackTracks, loadTrack, playingRef],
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
      progress.set(0);
      return;
    }
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      lastRenderedProgressRef.current = 0;
      progress.set(0);
      return;
    }
    const list = getPlaybackTracks();
    const index = findTrackIndex(list, currentIdRef.current);
    const prev = previousTrackIndex(index, list.length);
    if (prev >= 0) {
      await loadTrack(list[prev], playingRef.current, "manual");
    }
  }, [
    audioRef,
    currentIdRef,
    getPlaybackTracks,
    lastRenderedProgressRef,
    library.tracksRef,
    loadTrack,
    playingRef,
    progress,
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
            ? "Nie masz jeszcze ulubionych utworów."
            : "Nie ma tu jeszcze utworów.",
        );
        return;
      }

      const selectedTrack =
        (trackId ? list.find((track) => track.id === trackId) : null) ??
        list[0];
      void loadTrack(selectedTrack, true, "manual");
    },
    [audioRef, filterTracksForQueue, loadTrack, setError, setPlayingState, setSessionActive],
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
        setError("Nie masz jeszcze ulubionych utworów.");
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
    void playNext(true);
  }, [playNext]);

  const onRemoteTrackChange = useCallback(
    (info: RemoteTrackInfo) => {
      const list = tracksRef.current;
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
        if (target && !list.some((t) => t.id === target!.id)) {
          const updated = [...list, target];
          tracksRef.current = updated;
          setTracks(updated);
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
        if (!list.some((t) => t.id === dynamicTrack.id)) {
          const updated = [...list, dynamicTrack];
          tracksRef.current = updated;
          setTracks(updated);
        }
      }

      if (target && target.id !== currentIdRef.current) {
        currentIdRef.current = target.id;
        setCurrentTrackId(target.id);
      }
    },
    [currentIdRef, setCurrentTrackId, setTracks, tracksRef],
  );

  /**
   * Moves the session clock without pretending the skipped time was spent
   * focusing: the cue baseline moves along, so the tick does not count the
   * jump as a completed session.
   */
  const moveClockTo = useCallback(
    (targetMs: number) => {
      const settings = timerSettingsRef.current;
      const clock = timerClockRef.current;
      clock.elapsedMs = targetMs;
      if (clock.startedAtMs !== null) clock.startedAtMs = Date.now();
      setElapsed(elapsedSecondsFromMs(targetMs));

      if (settings.kind !== "intervals") {
        lastAnnouncedPhaseRef.current = {
          kind: settings.kind,
          phase: null,
          cycleIndex: null,
        };
        return;
      }
      const { phase, cycleIndex } = getIntervalPhase(targetMs, settings);
      const phaseChanged = lastAnnouncedPhaseRef.current.phase !== phase;
      lastAnnouncedPhaseRef.current = { kind: "intervals", phase, cycleIndex };
      if (phaseChanged && sessionStartedRef.current) {
        announceTimerCue(phase, settings, cycleIndex);
      }
    },
    [
      announceTimerCue,
      lastAnnouncedPhaseRef,
      sessionStartedRef,
      setElapsed,
      timerClockRef,
      timerSettingsRef,
    ],
  );

  const restartPhase = useCallback(() => {
    moveClockTo(
      restartTargetMs(
        readTimerElapsedMs(timerClockRef.current, Date.now()),
        timerSettingsRef.current,
      ),
    );
  }, [moveClockTo, timerClockRef, timerSettingsRef]);

  const skipPhase = useCallback(() => {
    const target = skipTargetMs(
      readTimerElapsedMs(timerClockRef.current, Date.now()),
      timerSettingsRef.current,
    );
    if (target !== null) moveClockTo(target);
  }, [moveClockTo, timerClockRef, timerSettingsRef]);

  const seek = useCallback(
    (value: number) => {
      engine.seek(value, library.tracks);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stable members only
    [engine.seek, library.tracks],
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

  const switchProfile = useCallback(
    async (profileId: string) => {
      rawSelectProfile(profileId);
      const activeProfile = profileStoreRef.current.profiles.find(
        (profile) => profile.id === profileId,
      );
      setMode(activeProfile?.theme ?? "deep");

      const listed = await switchActiveProfile(profileId);

      // Check if current track belongs to the new profile
      const isCurrentInNewProfile = listed.some(
        (t) => t.id === currentIdRef.current,
      );

      if (!isCurrentInNewProfile && listed.length > 0) {
        await loadTrack(listed[0], playingRef.current, "manual");
      }
    },
    [
      currentIdRef,
      loadTrack,
      playingRef,
      profileStoreRef,
      rawSelectProfile,
      setMode,
      switchActiveProfile,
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
    progress,
    duration: engine.duration,
    elapsed,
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
    deleteProfile,
    setError,
    refresh: library.refresh,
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
    setVolume: engine.setVolume,
    playbackRate: engine.playbackRate,
    setPlaybackRate: engine.setPlaybackRate,
    shuffleEnabled,
    toggleShuffle,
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
    restartPhase,
    skipPhase,
    updateTimerSettings,
    setTimerSettingsOpen,
  };
}
