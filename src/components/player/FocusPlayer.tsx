import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIdleDetection } from "../../hooks/useIdleDetection";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import type { FocusAnalyticsStore } from "../../lib/analytics";
import { isRemoteTrack, isTauriRuntime, resolvePlaylistTracks } from "../../lib/audio";
import {
  categorizeTrackWithStatus,
  getTrackCategory,
  type TrackCategory,
  type TrackCategoryStatus,
} from "../../lib/gemini";
import type { MusicProfile } from "../../lib/profiles";
import { DEFAULT_BREAK_MINI_GOALS, MIN_GOAL_LENGTH, normalizeGoal } from "../../lib/timer";
import {
  type FocusMode,
  type MiniGoal,
  type PlaybackQueue,
  type RemoteTrackInfo,
  type TimerKind,
  type TimerPhase,
  type TimerSettings,
  type Track,
} from "../../types";
import { Icon } from "../ui/Icon";
import { KaTeXTooltip } from "../ui/KaTeXTooltip";
import { MobileMenu } from "../ui/MobileMenu";
import { KeyboardShortcutsModal } from "../ui/KeyboardShortcutsModal";
import { MiniGoalChecklist } from "../tasks/MiniGoalChecklist";
import { InlineGoalEditor } from "../tasks/InlineGoalEditor";
import type { FocusAnalyticsSummary } from "../settings/ProfilePicker";
import { RemotePlayer } from "../audio/RemotePlayer";
import { HubPanel } from "../hub/HubPanel";
import { TimerSettings as TimerSettingsModal } from "../settings/TimerSettings";
import { PlaybackControls } from "./PlaybackControls";
import { FocusStatsBadge } from "./FocusStatsBadge";
import { HeaderControls } from "./HeaderControls";
import { ThumbnailBackground } from "./ThumbnailBackground";
import { ConfettiOverlay } from "./ConfettiOverlay";
import { TrackMetaDisplay } from "./TrackMetaDisplay";
import { PlaylistTracksModal } from "./PlaylistTracksModal";

interface FocusPlayerProps {
  tracks: Track[];
  musicDir: string;
  currentTrack: Track | null;
  profiles: MusicProfile[];
  activeProfileId: string;
  analyticsSummary?: FocusAnalyticsSummary;
  analyticsStore?: FocusAnalyticsStore;
  favoriteTrackIds: string[];
  favoritesOnly: boolean;
  currentTrackId: string | null;
  isPlaying: boolean;
  volume: number;
  duckingMultiplier?: number;
  progress: number;
  duration: number;
  playbackRate?: number;
  timerLabel: string;
  /** Last minute of a finite session — lights the countdown's warm halo. */
  isTimerFinalMinute?: boolean;
  currentPhase?: TimerPhase;
  mode: FocusMode;
  timerSettings: TimerSettings;
  timerSettingsOpen: boolean;
  hubOpen: boolean;
  busy: boolean;
  error: string | null;
  browserMode: boolean;
  windowPinned: boolean;
  onOpenHub: () => void;
  onCloseHub: () => void;
  onSelectProfile: (profileId: string) => void | Promise<void>;
  onCreateProfile: (name: string) => void | Promise<void>;
  onDeleteProfile: (profileId: string) => void | Promise<void>;
  onUserAboutMeChange?: (userAboutMe: string) => void;
  onSetFavoritesOnly: (enabled: boolean) => void;
  onToggleFavorite: (trackId: string) => void;
  onOpenFolder: () => void;
  onImport: () => void;
  onAddLink: (url: string) => void;
  onDropFiles: (files: File[]) => void;
  onRefresh: () => void;
  onSelectTrack: (trackId: string, autoplay?: boolean) => void;
  onRemoveTrack: (track: Track) => void;
  onTogglePlay: () => void | Promise<void>;
  onNext: () => void | Promise<void>;
  onPrevious: () => void | Promise<void>;
  shuffleEnabled?: boolean;
  onToggleShuffle?: () => void;
  repeatEnabled?: boolean;
  onToggleRepeat?: () => void;
  onVolume: (value: number) => void;
  onPlaybackRateChange?: (rate: number) => void;
  onSeek: (seconds: number) => void;
  onRemotePlaying: (playing: boolean) => void;
  onRemoteTime: (time: number) => void;
  onRemoteDuration: (duration: number) => void;
  onRemoteEnded: () => void;
  onRemoteError: (message: string) => void;
  onRemoteTrackChange?: (info: RemoteTrackInfo) => void;
  remoteSeekRequest: { value: number; token: number } | null;
  onOpenTimerSettings: (focus?: "goal" | "subtask") => void;
  onCloseTimerSettings: () => void;
  onTimerSettingsChange?: (settings: TimerSettings) => void;
  onChangeTimerSettings?: (settings: TimerSettings) => void;
  onClearError?: () => void;
  onPlayQueue: (queue: PlaybackQueue, trackId: string | null) => void;
  onSetWindowPinned: (pinned: boolean) => void | Promise<void>;
  onReorderTracks?: (sourceIndex: number, destinationIndex: number) => void;
  onMoveTrackToProfile?: (trackId: string, targetProfileId: string) => void;
}

const CONFETTI_TAP_COUNT = 15;

const UI_IDLE_DELAY_MS = 10_000;

export function FocusPlayer({
  tracks,
  currentTrack,
  profiles,
  activeProfileId,
  analyticsSummary,
  analyticsStore,
  favoriteTrackIds,
  favoritesOnly,
  isPlaying,
  volume,
  duckingMultiplier = 1.0,
  progress,
  duration,
  playbackRate = 1.0,
  timerLabel,
  isTimerFinalMinute = false,
  currentPhase,
  mode,
  timerSettings,
  timerSettingsOpen,
  hubOpen,
  error,
  browserMode,
  windowPinned,
  onOpenHub,
  onCloseHub,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onUserAboutMeChange,
  onSetFavoritesOnly,
  onToggleFavorite,
  onRefresh,
  onTogglePlay,
  onNext,
  onPrevious,
  shuffleEnabled = false,
  onToggleShuffle,
  repeatEnabled = false,
  onToggleRepeat,
  onVolume,
  onPlaybackRateChange,
  onSeek,
  onRemotePlaying,
  onRemoteTime,
  onRemoteDuration,
  onRemoteEnded,
  onRemoteError,
  onRemoteTrackChange,
  remoteSeekRequest,
  onOpenTimerSettings,
  onCloseTimerSettings,
  onTimerSettingsChange,
  onChangeTimerSettings,
  onClearError,
  onPlayQueue,
  onSetWindowPinned,
  onReorderTracks,
  onMoveTrackToProfile,
  musicDir,
  currentTrackId,
  busy = false,
  onImport,
  onAddLink,
  onDropFiles,
  onOpenFolder,
  onSelectTrack,
  onRemoveTrack,
}: FocusPlayerProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hotkeysModalOpen, setHotkeysModalOpen] = useState(false);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const uiIdle = useIdleDetection(UI_IDLE_DELAY_MS);

  const isBreakPhase = currentPhase === "break";

  const [inlineGoalDraft, setInlineGoalDraft] = useState(timerSettings.goal);
  const [goalRequiredError, setGoalRequiredError] = useState(false);
  const inlineGoalInputRef = useRef<HTMLTextAreaElement | null>(null);

  const triggerGoalRequiredAlert = useCallback(() => {
    setGoalRequiredError(true);
    requestAnimationFrame(() => {
      inlineGoalInputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    setInlineGoalDraft(timerSettings.goal);
    setGoalRequiredError(false);
  }, [timerSettings.goal, activeProfileId]);

  const commitInlineGoal = useCallback(() => {
    const trimmed = normalizeGoal(inlineGoalDraft);
    if (trimmed !== timerSettings.goal) {
      const updateFn = onTimerSettingsChange ?? onChangeTimerSettings;
      updateFn?.({
        ...timerSettings,
        goal: trimmed,
      });
    }
  }, [inlineGoalDraft, onChangeTimerSettings, onTimerSettingsChange, timerSettings]);

  const handleTogglePlay = useCallback(async () => {
    if (isPlaying) {
      await onTogglePlay();
      return;
    }

    if (isBreakPhase) {
      await onTogglePlay();
      return;
    }

    const draft = normalizeGoal(inlineGoalDraft);

    if (draft.length < MIN_GOAL_LENGTH) {
      triggerGoalRequiredAlert();
      return;
    }

    if (draft !== timerSettings.goal) {
      const updateFn = onTimerSettingsChange ?? onChangeTimerSettings;
      updateFn?.({
        ...timerSettings,
        goal: draft,
      });
    }

    await onTogglePlay();
  }, [
    inlineGoalDraft,
    isBreakPhase,
    isPlaying,
    onChangeTimerSettings,
    onTimerSettingsChange,
    onTogglePlay,
    timerSettings,
    triggerGoalRequiredAlert,
  ]);

  const handleGoalSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = normalizeGoal(inlineGoalDraft);
      if (trimmed.length < MIN_GOAL_LENGTH) {
        triggerGoalRequiredAlert();
        return;
      }
      setGoalRequiredError(false);
      const updateFn = onTimerSettingsChange ?? onChangeTimerSettings;
      updateFn?.({
        ...timerSettings,
        goal: trimmed,
      });
      if (!isPlaying) {
        void onTogglePlay();
      }
    },
    [
      inlineGoalDraft,
      isPlaying,
      onChangeTimerSettings,
      onTimerSettingsChange,
      onTogglePlay,
      timerSettings,
      triggerGoalRequiredAlert,
    ],
  );

  const currentPlaylistTracks = useMemo(() => {
    return resolvePlaylistTracks(currentTrack, tracks);
  }, [currentTrack, tracks]);

  const hasCurrentPlaylist = useMemo(() => {
    if (
      currentTrack?.source === "spotify" &&
      (currentTrack.providerKind === "playlist" || currentTrack.providerKind === "album") &&
      currentPlaylistTracks.length === 1 && currentPlaylistTracks[0]?.id === currentTrack.id
    ) {
      return false;
    }
    return Boolean(
      currentTrack &&
        (currentTrack.playlistId ||
          currentTrack.providerKind === "playlist" ||
          currentTrack.providerKind === "album" ||
          currentPlaylistTracks.length > 1),
    );
  }, [currentPlaylistTracks.length, currentTrack]);

  useKeyboardShortcuts({
    onTogglePlay: () => void handleTogglePlay(),
    onNext: () => void onNext(),
    onPrevious: () => void onPrevious(),
    onToggleShuffle: () => onToggleShuffle?.(),
    onToggleRepeat: () => onToggleRepeat?.(),
    // `.mobile-menu-overlay` sits at z-index 200, above the hub (100) and the
    // timer dialog (110). None of these handlers closed the sheet, so a global
    // shortcut pressed while it was open produced NO visible change — the
    // dialog opened underneath. Escape then closed the sheet and the dialog
    // suddenly appeared, which reads as a glitch rather than a shortcut.
    onToggleLibrary: () => {
      closeMobileMenu();
      if (hubOpen) onCloseHub();
      else onOpenHub();
    },
    onToggleTimer: () => {
      closeMobileMenu();
      if (timerSettingsOpen) onCloseTimerSettings();
      else openFullTimerSettings();
    },
    onToggleProfile: () => {
      closeMobileMenu();
      if (hubOpen) onCloseHub();
      else onOpenHub();
    },
    onToggleShortcuts: () => {
      closeMobileMenu();
      setHotkeysModalOpen((prev) => !prev);
    },
    onSpeedUp: () => {
      if (onPlaybackRateChange) {
        const nextRate = Math.min(2.0, Math.round((playbackRate + 0.1) * 10) / 10);
        onPlaybackRateChange(nextRate);
      }
    },
    onSpeedDown: () => {
      if (onPlaybackRateChange) {
        const nextRate = Math.max(0.5, Math.round((playbackRate - 0.1) * 10) / 10);
        onPlaybackRateChange(nextRate);
      }
    },
    onEscape: () => {
      if (hotkeysModalOpen) {
        setHotkeysModalOpen(false);
        return;
      }
      // The sheet is the TOPMOST layer (z 200), so it must be dismissed before
      // anything underneath. Without this, Escape closed a dialog the user
      // could not even see was open, and the sheet stayed.
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
      if (timerSettingsOpen) {
        onCloseTimerSettings();
        return;
      }
      if (hubOpen) {
        onCloseHub();
        return;
      }
      if (windowPinned) {
        void onSetWindowPinned(false);
      }
    },
  });

  const [categoryStatus, setCategoryStatus] =
    useState<TrackCategoryStatus>("idle");
  const [currentCategory, setCurrentCategory] = useState<TrackCategory | null>(
    null,
  );
  const [favoriteBursting, setFavoriteBursting] = useState(false);
  const [confettiBursting, setConfettiBursting] = useState(false);
  const [confettiBurstId, setConfettiBurstId] = useState(0);
  const favoriteBurstTimerRef = useRef<number | null>(null);
  const timerTapCountRef = useRef(0);
  const confettiTimerRef = useRef<number | null>(null);
  const categoryRequestRef = useRef<{
    abortController: AbortController;
    trackId: string;
  } | null>(null);
  const categoryMountedRef = useRef(true);

  useEffect(() => {
    categoryMountedRef.current = true;
    return () => {
      categoryMountedRef.current = false;
      if (categoryRequestRef.current) {
        categoryRequestRef.current.abortController.abort();
      }
    };
  }, []);

  const requestCategory = useCallback(
    async (track: Track, forceRequery = false) => {
      const existingCategory = getTrackCategory(track);
      if (existingCategory && !forceRequery) {
        // A request for a DIFFERENT track may still be in flight. This branch
        // used to return before touching `categoryRequestRef`, so the
        // staleness guard below (`…ref.current?.trackId !== track.id`) still
        // saw the old track's id, passed, and wrote the previous track's genre
        // next to the new track's title. `getTrackCategory` returns non-null
        // for any cached or manually-categorised track, so this path is hit
        // constantly. Invalidate first, then return.
        if (categoryRequestRef.current) {
          categoryRequestRef.current.abortController.abort();
          categoryRequestRef.current = null;
        }
        setCategoryStatus("idle");
        setCurrentCategory(existingCategory);
        return;
      }

      if (categoryRequestRef.current) {
        categoryRequestRef.current.abortController.abort();
        categoryRequestRef.current = null;
      }

      const abortController = new AbortController();
      categoryRequestRef.current = {
        abortController,
        trackId: track.id,
      };

      setCategoryStatus("categorizing");
      setCurrentCategory(existingCategory);

      try {
        const result = await categorizeTrackWithStatus(
          track,
          abortController.signal,
          forceRequery,
        );

        if (
          !categoryMountedRef.current ||
          categoryRequestRef.current?.trackId !== track.id
        ) {
          return;
        }

        setCategoryStatus(result.status);
        setCurrentCategory(result.category);
      } catch {
        if (
          !categoryMountedRef.current ||
          categoryRequestRef.current?.trackId !== track.id
        ) {
          return;
        }
        setCategoryStatus("request-failed");
      } finally {
        if (categoryRequestRef.current?.trackId === track.id) {
          categoryRequestRef.current = null;
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!currentTrack) {
      if (categoryRequestRef.current) {
        categoryRequestRef.current.abortController.abort();
        categoryRequestRef.current = null;
      }
      setCategoryStatus("idle");
      setCurrentCategory(null);
      return;
    }

    void requestCategory(currentTrack);
  }, [currentTrack, requestCategory]);

  useEffect(
    () => () => {
      if (favoriteBurstTimerRef.current !== null) {
        window.clearTimeout(favoriteBurstTimerRef.current);
      }
      if (confettiTimerRef.current !== null) {
        window.clearTimeout(confettiTimerRef.current);
      }
    },
    [],
  );

  const [timerSettingsCompact, setTimerSettingsCompact] = useState(false);
  const [timerSettingsFocus, setTimerSettingsFocus] = useState<
    "goal" | "subtask"
  >("goal");

  const durationForGoal =
    timerSettings.kind === "timer"
      ? (timerSettings.durationMinutes ?? 25)
      : timerSettings.workDurationMinutes;
  const goalPlaceholder =
    timerSettings.kind === "infinite"
      ? "Co chcesz teraz zrobić?…"
      : `Co chcesz zrobić przez kolejne ${durationForGoal} minut?…`;

  const handleSelectMode = useCallback(
    (kind: TimerKind) => {
      const updateFn = onTimerSettingsChange ?? onChangeTimerSettings;
      if (kind === "intervals") {
        updateFn?.({
          ...timerSettings,
          kind: "intervals",
          workDurationMinutes: timerSettings.workDurationMinutes || 25,
          breakDurationMinutes: timerSettings.breakDurationMinutes || 5,
          durationMinutes: timerSettings.workDurationMinutes || 25,
        });
      } else if (kind === "timer") {
        updateFn?.({
          ...timerSettings,
          kind: "timer",
          durationMinutes: timerSettings.durationMinutes ?? 25,
        });
      } else if (kind === "infinite") {
        updateFn?.({
          ...timerSettings,
          kind: "infinite",
          durationMinutes: null,
        });
      }
    },
    [onChangeTimerSettings, onTimerSettingsChange, timerSettings],
  );


  const openFullTimerSettings = useCallback(
    (focus: "goal" | "subtask" = "goal") => {
      setTimerSettingsCompact(false);
      setTimerSettingsFocus(focus);
      onOpenTimerSettings(focus);
    },
    [onOpenTimerSettings],
  );

  const handleTrayQuickPomodoro = useCallback(() => {
    const updateFn = onTimerSettingsChange ?? onChangeTimerSettings;
    // Only fill in what the user has NOT configured. This used to hard-code
    // 25/5, so jumping back in from the tray icon permanently overwrote a
    // configured 50/10 / 90-minute setup through the full
    // `updateTimerSettings` → storage path — no confirmation, no undo. The tray
    // action is "get me into a session", not "reset my configuration".
    const workDurationMinutes = timerSettings.workDurationMinutes || 25;
    const breakDurationMinutes = timerSettings.breakDurationMinutes || 5;
    updateFn?.({
      ...timerSettings,
      kind: "intervals",
      durationMinutes: timerSettings.durationMinutes ?? workDurationMinutes,
      workDurationMinutes,
      breakDurationMinutes,
    });

    // Also don't hijack playback: only start something when nothing is loaded.
    if (!currentTrackId) {
      const focusTrack =
        tracks.find(
          (track) => track.source === "youtube" && track.category === "LOFI",
        ) ?? tracks[0];
      if (focusTrack) {
        onSelectTrack(focusTrack.id, true);
      }
    }

    void onSetWindowPinned(true);
    openFullTimerSettings("goal");
  }, [
    currentTrackId,
    onChangeTimerSettings,
    onSelectTrack,
    onSetWindowPinned,
    onTimerSettingsChange,
    openFullTimerSettings,
    timerSettings,
    tracks,
  ]);

  const handleTrayQuickPomodoroRef = useRef(handleTrayQuickPomodoro);
  useEffect(() => {
    handleTrayQuickPomodoroRef.current = handleTrayQuickPomodoro;
  }, [handleTrayQuickPomodoro]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const stop = await listen("tray-quick-pomodoro", () => {
          if (!cancelled) {
            handleTrayQuickPomodoroRef.current();
          }
        });
        if (cancelled) {
          stop();
        } else {
          unlisten = stop;
        }
      } catch {
        // The tray event is an optional convenience: if the listener cannot
        // be registered, the app must still work. Previously this IIFE was
        // `void`ed with no catch, so a failure surfaced as an unhandled
        // rejection on every mount.
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const handleBreakMiniGoalsChange = useCallback(
    (nextBreakMiniGoals: MiniGoal[]) => {
      const nextSettings = {
        ...timerSettings,
        breakMiniGoals: nextBreakMiniGoals,
      };
      (onTimerSettingsChange ?? onChangeTimerSettings)?.(nextSettings);
    },
    [onChangeTimerSettings, onTimerSettingsChange, timerSettings],
  );

  const handleMiniGoalsChange = useCallback(
    (next: MiniGoal[]) => {
      const updateFn = onTimerSettingsChange ?? onChangeTimerSettings;
      updateFn?.({
        ...timerSettings,
        miniGoals: next,
      });
    },
    [onChangeTimerSettings, onTimerSettingsChange, timerSettings],
  );

  // Stable identity: an inline arrow here defeated the memo() on
  // TimerSettings, re-rendering the whole dialog on every 1s timer tick.
  const handleTimerSettingsUpdate = useCallback(
    (settings: TimerSettings) => {
      (onTimerSettingsChange ?? onChangeTimerSettings)?.(settings);
    },
    [onChangeTimerSettings, onTimerSettingsChange],
  );

  // PERF: stable identities so the memoized HubPanel does not re-render on
  // every playback progress tick.
  const handleHubSelectTrack = useCallback(
    (trackId: string) => {
      void onSelectTrack(trackId, true);
    },
    [onSelectTrack],
  );
  const handleHeaderOpenHub = useCallback(() => {
    setMobileMenuOpen(false);
    onOpenHub();
  }, [onOpenHub]);

  const activeProfile = useMemo(
    () => profiles.find((profile) => profile.id === activeProfileId),
    [activeProfileId, profiles],
  );
  const profileLabel = activeProfile?.name ?? "Default profile";

  const isRemote = isRemoteTrack(currentTrack);

  const durationSummary = useMemo(() => {
    if (timerSettings.kind === "infinite") return "Infinite focus";
    if (timerSettings.kind === "intervals") {
      const phaseLabel = isBreakPhase ? "Break" : "Work";
      return `${phaseLabel} · ${timerSettings.workDurationMinutes}m / ${timerSettings.breakDurationMinutes}m`;
    }
    return `${timerSettings.durationMinutes ?? 60}m session`;
  }, [
    isBreakPhase,
    timerSettings.breakDurationMinutes,
    timerSettings.durationMinutes,
    timerSettings.kind,
    timerSettings.workDurationMinutes,
  ]);

  // Pinning manipulates the native window, so it is only meaningful in the
  // desktop shell. Hard-coding `true` made the button look functional in
  // browser/dev mode while clicking it did nothing visible.
  const windowPinAvailable = isTauriRuntime();

  const handleSetFavoriteBursting = useCallback((bursting: boolean) => {
    if (favoriteBurstTimerRef.current !== null) {
      window.clearTimeout(favoriteBurstTimerRef.current);
    }
    setFavoriteBursting(bursting);
    if (bursting) {
      favoriteBurstTimerRef.current = window.setTimeout(() => {
        favoriteBurstTimerRef.current = null;
        setFavoriteBursting(false);
      }, 760);
    }
  }, []);

  // PERF: stable identities so the memoized header/meta/menu children skip
  // re-renders on every one-second timer tick.
  const openMobileMenu = useCallback(() => setMobileMenuOpen(true), []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);
  // Stable identities: an inline arrow here defeats MobileMenu's memo, so the
  // whole framer-motion tree re-rendered on every 1s timer tick.
  const openShortcutsModal = useCallback(
    () => setHotkeysModalOpen(true),
    [],
  );
  const closeShortcutsModal = useCallback(
    () => setHotkeysModalOpen(false),
    [],
  );
  const openPlaylistModal = useCallback(() => setPlaylistModalOpen(true), []);
  const closePlaylistModal = useCallback(() => setPlaylistModalOpen(false), []);
  const openMobileTimer = useCallback(() => {
    setMobileMenuOpen(false);
    openFullTimerSettings();
  }, [openFullTimerSettings]);
  const openMobileLibrary = useCallback(() => {
    setMobileMenuOpen(false);
    onOpenHub();
  }, [onOpenHub]);
  const openMobileProfiles = openMobileLibrary;
  const handleRequestCategory = useCallback(
    (track: Track) => {
      void requestCategory(track);
    },
    [requestCategory],
  );

  const modeSwitcherControl = useMemo(
    () => (
      <div
        className="quick-pomodoro-control mode-switcher-pill"
        role="group"
        aria-label="Wybór trybu timera"
      >
        <KaTeXTooltip formula="\text{Interwały Pomodoro (25/5)}">
          <button
            type="button"
            className={`mode-switch-btn ${timerSettings.kind === "intervals" ? "is-active" : ""}`}
            aria-label="Tryb interwałów"
            aria-pressed={timerSettings.kind === "intervals"}
            onClick={() => handleSelectMode("intervals")}
          >
            <Icon name="intervals" size={13} />
            <span className="mode-switch-text">Interwały</span>
          </button>
        </KaTeXTooltip>

        <KaTeXTooltip formula="\text{Minutnik sesji}">
          <button
            type="button"
            className={`mode-switch-btn ${timerSettings.kind === "timer" ? "is-active" : ""}`}
            aria-label="Tryb minutnika"
            aria-pressed={timerSettings.kind === "timer"}
            onClick={() => handleSelectMode("timer")}
          >
            <Icon name="stopwatch" size={13} />
            <span className="mode-switch-text">Minutnik</span>
          </button>
        </KaTeXTooltip>

        <KaTeXTooltip formula="\text{Tryb ciągły (∞)}">
          <button
            type="button"
            className={`mode-switch-btn ${timerSettings.kind === "infinite" ? "is-active" : ""}`}
            aria-label="Tryb ciągły"
            aria-pressed={timerSettings.kind === "infinite"}
            onClick={() => handleSelectMode("infinite")}
          >
            <Icon name="infinity" size={13} />
            <span className="mode-switch-text">Ciągły</span>
          </button>
        </KaTeXTooltip>
      </div>
    ),
    [handleSelectMode, timerSettings.kind],
  );

  const handleTimerTap = () => {
    timerTapCountRef.current += 1;
    if (timerTapCountRef.current < CONFETTI_TAP_COUNT) {
      void handleTogglePlay();
      return;
    }

    timerTapCountRef.current = 0;
    setConfettiBurstId((current) => current + 1);
    setConfettiBursting(true);
    if (confettiTimerRef.current !== null) {
      window.clearTimeout(confettiTimerRef.current);
    }
    // Must outlast the CSS animation, not just approximate it:
    // `timer-confetti-fly` runs 2.2s and each piece adds up to 120ms of
    // `--confetti-delay`, so the last piece finishes at 2320ms. The old 2000ms
    // timeout unmounted the overlay mid-flight and the tail popped out of
    // existence. 2400ms leaves a small margin for the delay.
    confettiTimerRef.current = window.setTimeout(() => {
      confettiTimerRef.current = null;
      setConfettiBursting(false);
    }, 2_400);
  };

  const shellClasses = [
    "focus-shell",
    `mode-${mode}`,
    browserMode ? "is-browser" : "",
    windowPinned ? "is-window-pinned" : "",
    favoritesOnly ? "is-favorites-only" : "",
    uiIdle ? "is-ui-idle" : "",
    // The final-minute halo existed in CSS but nothing ever set this class,
    // so the countdown never warmed up as the session ran out.
    isTimerFinalMinute ? "is-timer-final-minute" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={shellClasses}>
      <ThumbnailBackground
        thumbnail={currentTrack?.thumbnailDataUrl ?? currentTrack?.thumbnail}
        isPlaying={isPlaying}
      />
      <div className="focus-atmosphere" aria-hidden="true" />
      <div className="focus-vignette" aria-hidden="true" />
      {confettiBursting ? (
        <ConfettiOverlay key={confettiBurstId} burstId={confettiBurstId} />
      ) : null}

      <header className="focus-top">
        <div className="focus-top-left">
          <FocusStatsBadge
            streakDays={analyticsSummary?.streakDays ?? 0}
            todaySeconds={analyticsSummary?.todaySeconds ?? 0}
          />
        </div>

        <HeaderControls
          windowPinned={windowPinned}
          windowPinAvailable={windowPinAvailable}
          volume={volume}
          onVolume={onVolume}
          onSetWindowPinned={onSetWindowPinned}
          onOpenHub={handleHeaderOpenHub}
          onOpenTimerSettings={openFullTimerSettings}
          onOpenMobileMenu={openMobileMenu}
          mobileMenuOpen={mobileMenuOpen}
          leading={modeSwitcherControl}
        />
      </header>

      <MobileMenu
        open={mobileMenuOpen}
        profileLabel={profileLabel}
        durationLabel={durationSummary}
        trackCount={tracks.length}
        favoritesOnly={favoritesOnly}
        volume={volume}
        windowPinned={windowPinned}
        windowPinAvailable={windowPinAvailable}
        analyticsSummary={analyticsSummary}
        analyticsStore={analyticsStore}
        onClose={closeMobileMenu}
        onOpenTimer={openMobileTimer}
        onOpenLibrary={openMobileLibrary}
        onOpenProfiles={openMobileProfiles}
        onOpenShortcuts={openShortcutsModal}
        onSetFavoritesOnly={onSetFavoritesOnly}
        onVolume={onVolume}
        onSetWindowPinned={onSetWindowPinned}
      />

      <main className="focus-center">
        <div
          className="timer-display"
          role="button"
          tabIndex={0}
          // The label used to promise "Activate to open timer settings" while
          // `handleTimerTap` only counted towards a confetti burst at 15 taps —
          // so a screen-reader user activated it and nothing happened. Say what
          // it actually does.
          aria-label={`Timer ${timerLabel}. Tap ${CONFETTI_TAP_COUNT} times for a surprise`}
          onClick={handleTimerTap}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              // Without this the keypress also bubbled to the global shortcut
              // listener, so one Space both counted a confetti tap AND toggled
              // playback.
              event.stopPropagation();
              handleTimerTap();
            }
          }}
        >
          {timerLabel}
        </div>

        {!isBreakPhase ? (
          <InlineGoalEditor
            key={activeProfileId}
            settings={timerSettings}
            value={inlineGoalDraft}
            placeholder={goalPlaceholder}
            invalid={goalRequiredError}
            inputRef={inlineGoalInputRef}
            onValueChange={(value) => {
              setInlineGoalDraft(value);
              if (normalizeGoal(value).length >= MIN_GOAL_LENGTH) setGoalRequiredError(false);
            }}
            onCommit={commitInlineGoal}
            onSubmit={handleGoalSubmit}
            onSettingsChange={handleTimerSettingsUpdate}
          />
        ) : (
          <div className="timer-goal-break-banner">
            ☕ Korzystaj z przerwy!
          </div>
        )}

        <section
          className={
            windowPinned
              ? "focus-mini-goals focus-mini-goals--flat focus-mini-goals--pinned"
              : "focus-mini-goals focus-mini-goals--flat focus-mini-goals--desktop"
          }
          aria-label={isBreakPhase ? "Break subtasks" : "Subtasks"}
        >
          <MiniGoalChecklist
            items={
              isBreakPhase
                ? timerSettings.breakMiniGoals &&
                  timerSettings.breakMiniGoals.length > 0
                  ? timerSettings.breakMiniGoals
                  : DEFAULT_BREAK_MINI_GOALS
                : timerSettings.miniGoals
            }
            mainGoal={isBreakPhase ? "Czas na Przerwę" : timerSettings.goal}
            userAboutMe={timerSettings.userAboutMe}
            workDurationMinutes={timerSettings.workDurationMinutes}
            timerKind={timerSettings.kind === "intervals" ? "intervals" : "timer"}
            breakDurationMinutes={timerSettings.breakDurationMinutes}
            label={isBreakPhase ? "Przerwowe micro-cele" : "Subtasks"}
            isBreakPhase={isBreakPhase}
            onChange={
              isBreakPhase ? handleBreakMiniGoalsChange : handleMiniGoalsChange
            }
          />
        </section>
      </main>

      <footer className="focus-bottom">
        <TrackMetaDisplay
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          favoriteTrackIds={favoriteTrackIds}
          favoriteBursting={favoriteBursting}
          categoryStatus={categoryStatus}
          currentCategory={currentCategory}
          hasPlaylist={hasCurrentPlaylist}
          playlistTrackCount={currentTrack?.source === "spotify" ? undefined : currentPlaylistTracks.length}
          onOpenPlaylistModal={openPlaylistModal}
          onOpenHub={onOpenHub}
          onToggleFavorite={onToggleFavorite}
          onRequestCategory={handleRequestCategory}
          onSetFavoriteBursting={handleSetFavoriteBursting}
        />

        <PlaybackControls
          isPlaying={isPlaying}
          progress={progress}
          duration={duration}
          mode={mode}
          playbackRate={playbackRate}
          onTogglePlay={handleTogglePlay}
          onNext={onNext}
          onPrevious={onPrevious}
          onSeek={onSeek}
          onPlaybackRateChange={onPlaybackRateChange}
          shuffleEnabled={shuffleEnabled}
          onToggleShuffle={onToggleShuffle}
          repeatEnabled={repeatEnabled}
          onToggleRepeat={onToggleRepeat}
        />

        <div className="focus-controls focus-stats">
          <KaTeXTooltip formula={`\\text{Volume: ${Math.round(volume * 100)}\\%}`}>
            <div className="volume" aria-label="Volume strip">
              <Icon name="volume" size={18} />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                style={{ "--vol": `${Math.round(volume * 100)}%` } as React.CSSProperties}
                aria-label="Volume"
                onChange={(event) => onVolume(Number(event.target.value))}
              />
            </div>
          </KaTeXTooltip>
        </div>
      </footer>

      {isRemote ? (
        <RemotePlayer
          track={currentTrack}
          playing={isPlaying}
          volume={volume * duckingMultiplier}
          playbackRate={playbackRate}
          seekRequest={remoteSeekRequest}
          onPlaying={onRemotePlaying}
          onTime={onRemoteTime}
          onDuration={onRemoteDuration}
          onEnded={onRemoteEnded}
          onError={onRemoteError}
          onTrackChange={onRemoteTrackChange}
        />
      ) : null}

      <HubPanel
        open={hubOpen}
        onClose={onCloseHub}
        tracks={tracks}
        activeProfileName={profileLabel}
        currentTrackCategory={currentCategory}
        currentTrackId={currentTrackId}
        favoriteTrackIds={favoriteTrackIds}
        favoritesOnly={favoritesOnly}
        musicDir={musicDir}
        busy={busy}
        onImport={onImport}
        onAddLink={onAddLink}
        onDropFiles={onDropFiles}
        onOpenFolder={onOpenFolder}
        onSelectTrack={handleHubSelectTrack}
        onRemoveTrack={onRemoveTrack}
        onToggleFavorite={onToggleFavorite}
        onPlayQueue={onPlayQueue}
        onReorderTracks={onReorderTracks}
        onMoveTrackToProfile={onMoveTrackToProfile}
        profiles={profiles}
        activeProfileId={activeProfileId}
        analyticsStore={analyticsStore}
        userAboutMe={timerSettings.userAboutMe}
        onSelectProfile={onSelectProfile}
        onCreateProfile={onCreateProfile}
        onDeleteProfile={onDeleteProfile}
        onUserAboutMeChange={onUserAboutMeChange}
      />

      <TimerSettingsModal
        open={timerSettingsOpen}
        settings={timerSettings}
        compact={timerSettingsCompact}
        initialFocus={timerSettingsFocus}
        onClose={onCloseTimerSettings}
        onChange={handleTimerSettingsUpdate}
      />

      <KeyboardShortcutsModal
        open={hotkeysModalOpen}
        onClose={closeShortcutsModal}
      />

      <PlaylistTracksModal
        open={playlistModalOpen}
        onClose={closePlaylistModal}
        playlistTitle={
          currentTrack?.playlistTitle ||
          (currentTrack?.providerKind === "playlist" || currentTrack?.providerKind === "album"
            ? currentTrack.title
            : undefined)
        }
        tracks={currentPlaylistTracks}
        currentTrackId={currentTrackId}
        onSelectTrack={onSelectTrack}
        favoriteTrackIds={favoriteTrackIds}
        onToggleFavorite={onToggleFavorite}
      />

      {error ? (
        <div className="error-toast" role="alert" aria-live="assertive">
          <span className="error-toast-text">{error}</span>
          <KaTeXTooltip formula="\text{Dismiss error}">
            <button
              type="button"
              className="error-toast-close"
              aria-label="Dismiss error"
              onClick={onClearError ?? onRefresh}
            >
              <Icon name="close" size={14} />
            </button>
          </KaTeXTooltip>
        </div>
      ) : null}
    </div>
  );
}
