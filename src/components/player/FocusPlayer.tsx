import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useAmbient } from "../../hooks/useAmbient";
import { useDayMoment } from "../../hooks/useDayMoment";
import { useIdleDetection } from "../../hooks/useIdleDetection";
import { useKeepsakes } from "../../hooks/useKeepsakes";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { useMiniWindow } from "../../hooks/useMiniWindow";
import { usePreferences } from "../../hooks/usePreferences";
import { useSignalValue } from "../../hooks/useSignal";
import { useSunglasses } from "../../hooks/useSunglasses";
import { useTheme } from "../../hooks/useTheme";
import { useThoughts } from "../../hooks/useThoughts";
import { useTrackCategory } from "../../hooks/useTrackCategory";
import { useWindowDrag } from "../../hooks/useWindowDrag";
import {
  createDefaultAnalyticsStore,
  loadDailyGoalMinutes,
  saveDailyGoalMinutes,
  type FocusAnalyticsStore,
} from "../../lib/analytics";
import { isRemoteTrack, isTauriRuntime, resolvePlaylistTracks } from "../../lib/audio";
import { setAutostart } from "../../lib/autostart";
import { FOOTER_HEIGHT, type Perch } from "../../lib/companionSpot";
import { pluralPl } from "../../lib/format";
import {
  cycleSize,
  miniLayout,
  nextCorner,
  stepSize,
  type WindowView,
} from "../../lib/miniWindow";
import { occasionOn } from "../../lib/occasions";
import type { CueKind } from "../../lib/phaseCues";
import type { MusicProfile } from "../../lib/profiles";
import type { Signal } from "../../lib/signal";
import { DEFAULT_BREAK_MINI_GOALS, getIntervalPhase } from "../../lib/timer";
import {
  hideWindow,
  onWindowCue,
  popupWindowMenu,
  quitApp,
} from "../../lib/window";
import { windowMenu } from "../../lib/windowMenu";
import type {
  FocusAnalyticsSummary,
  FocusMode,
  MiniGoal,
  MiniSize,
  ParkedThought,
  PlaybackQueue,
  RemoteTrackInfo,
  TimerKind,
  TimerPhase,
  TimerSettings,
  Track,
} from "../../types";
import { RemotePlayer } from "../audio/RemotePlayer";
import { Scene } from "../scene/Scene";
import { SceneLife } from "../scene/SceneLife";
import { MiniGoalChecklist } from "../tasks/MiniGoalChecklist";
import { Icon } from "../ui/Icon";
import { TooltipHost } from "../ui/TooltipHost";
import type { MainMenuItem } from "../panels/MainMenu";
import { FocusStatsBadge } from "./FocusStatsBadge";
import { GoalLine } from "./GoalLine";
import { HeaderControls } from "./HeaderControls";
import { MiniPlayer } from "./MiniPlayer";
import { PlaybackControls } from "./PlaybackControls";
import { PlaylistTracksModal } from "./PlaylistTracksModal";
import { SessionClock } from "./SessionClock";
import { SpeedControl } from "./SpeedControl";
import { TrackMetaDisplay } from "./TrackMetaDisplay";
import { VolumeSlider } from "./VolumeSlider";

// PERF: panels are loaded the first time they are opened.
const HubPanel = lazy(() =>
  import("../hub/HubPanel").then((module) => ({ default: module.HubPanel })),
);
const TimerSettingsPanel = lazy(() =>
  import("../settings/TimerSettings").then((module) => ({
    default: module.TimerSettings,
  })),
);
const AmbientPanel = lazy(() => import("../panels/AmbientPanel"));
const CompanionPanel = lazy(() => import("../panels/CompanionPanel"));
const MainMenu = lazy(() => import("../panels/MainMenu"));
const SettingsPanel = lazy(() => import("../panels/SettingsPanel"));
const ShortcutsPanel = lazy(() => import("../panels/ShortcutsPanel"));
const StatsPanel = lazy(() => import("../panels/StatsPanel"));
const ThoughtsPanel = lazy(() => import("../panels/ThoughtsPanel"));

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
  progress: Signal<number>;
  duration: Signal<number>;
  playbackRate?: number;
  /** Session clock in seconds. */
  elapsed: Signal<number>;
  mode: FocusMode;
  timerSettings: TimerSettings;
  timerSettingsOpen: boolean;
  hubOpen: boolean;
  busy: boolean;
  error: string | null;
  windowPinned: boolean;
  onOpenHub: () => void;
  onCloseHub: () => void;
  onSelectProfile: (profileId: string) => void | Promise<void>;
  onCreateProfile: (name: string) => void | Promise<void>;
  onDeleteProfile: (profileId: string) => void | Promise<void>;
  onUserAboutMeChange?: (userAboutMe: string) => void;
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
  onChangeTimerSettings: (settings: TimerSettings) => void;
  onRestartPhase?: () => void;
  onSkipPhase?: () => void;
  onPlayCue?: (kind: CueKind) => void;
  onClearError?: () => void;
  onPlayQueue: (queue: PlaybackQueue, trackId: string | null) => void;
  onSetWindowPinned: (pinned: boolean) => void | Promise<void>;
  onWindowError?: (message: string) => void;
  onReorderTracks?: (sourceIndex: number, destinationIndex: number) => void;
  onMoveTrackToProfile?: (trackId: string, targetProfileId: string) => void;
}

type Panel =
  | "menu"
  | "ambient"
  | "thoughts"
  | "stats"
  | "settings"
  | "shortcuts"
  | "companion"
  | "playlist";

const UI_IDLE_DELAY_MS = 10_000;
/** Once the pointer has left the window, nobody is about to click. */
const LEAVE_DELAY_MS = 4_000;
const MINI_LEAVE_DELAY_MS = 1_200;
const MIN_RATE = 0.5;
const MAX_RATE = 2;

export function FocusPlayer({
  tracks,
  musicDir,
  currentTrack,
  profiles,
  activeProfileId,
  analyticsSummary,
  analyticsStore,
  favoriteTrackIds,
  favoritesOnly,
  currentTrackId,
  isPlaying,
  volume,
  duckingMultiplier = 1,
  progress,
  duration,
  playbackRate = 1,
  elapsed,
  mode,
  timerSettings,
  timerSettingsOpen,
  hubOpen,
  busy,
  error,
  windowPinned,
  onOpenHub,
  onCloseHub,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onUserAboutMeChange,
  onToggleFavorite,
  onOpenFolder,
  onImport,
  onAddLink,
  onDropFiles,
  onRefresh,
  onSelectTrack,
  onRemoveTrack,
  onTogglePlay,
  onNext,
  onPrevious,
  shuffleEnabled = false,
  onToggleShuffle,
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
  onChangeTimerSettings,
  onRestartPhase,
  onSkipPhase,
  onPlayCue,
  onClearError,
  onPlayQueue,
  onSetWindowPinned,
  onWindowError,
  onReorderTracks,
  onMoveTrackToProfile,
}: FocusPlayerProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const opened = useOpenedOnce({
    hub: hubOpen,
    timer: timerSettingsOpen,
    menu: panel === "menu",
    ambient: panel === "ambient",
    thoughts: panel === "thoughts",
    stats: panel === "stats",
    settings: panel === "settings",
    shortcuts: panel === "shortcuts",
    companion: panel === "companion",
  });
  const anyPanelOpen = panel !== null || hubOpen || timerSettingsOpen;

  const { preferences, updatePreferences } = usePreferences();
  const { thoughts, parkThought, removeThought } = useThoughts();
  const ambient = useAmbient({
    isPlaying,
    followsMusic: preferences.ambientFollowsMusic,
    duckingMultiplier,
  });
  const {
    status: categoryStatus,
    category: currentCategory,
    requestCategory,
  } = useTrackCategory(currentTrack);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(loadDailyGoalMinutes);
  const { keepsakes, updateKeepsakes } = useKeepsakes();
  const { day, lateNight } = useDayMoment();
  const occasion = useMemo(
    () =>
      preferences.seasonal ? occasionOn(new Date(), preferences.companion) : null,
    // `day` stands for "today".
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [day, preferences.companion, preferences.seasonal],
  );
  const shades = useSunglasses(shellRef);
  const away =
    useIdleDetection(
      UI_IDLE_DELAY_MS,
      windowPinned ? MINI_LEAVE_DELAY_MS : LEAVE_DELAY_MS,
    ) && !anyPanelOpen;
  // Before anything runs, the controls are what the user is looking for.
  const uiIdle = away && preferences.dimWhenIdle && isPlaying;

  const phase = useSignalValue(elapsed, (seconds): TimerPhase | null =>
    timerSettings.kind === "intervals"
      ? getIntervalPhase(seconds * 1000, timerSettings).phase
      : null,
  );
  const isBreak = phase === "break";
  const { terrain, isNight } = useTheme(
    preferences.theme,
    phase,
    currentTrack?.thumbnailDataUrl ?? currentTrack?.thumbnail,
  );

  /* ---- Panels: only one is open at a time ------------------------------ */

  const openPanel = useCallback(
    (next: Panel) => {
      onCloseHub();
      onCloseTimerSettings();
      setPanel(next);
    },
    [onCloseHub, onCloseTimerSettings],
  );
  const closePanel = useCallback(() => setPanel(null), []);
  const togglePanel = (next: Panel) =>
    panel === next ? closePanel() : openPanel(next);

  const openHub = useCallback(() => {
    setPanel(null);
    onCloseTimerSettings();
    onOpenHub();
  }, [onCloseTimerSettings, onOpenHub]);

  const [timerSettingsFocus, setTimerSettingsFocus] = useState<
    "goal" | "subtask"
  >("goal");
  const openTimerSettings = useCallback(
    (focus: "goal" | "subtask" = "goal") => {
      setPanel(null);
      onCloseHub();
      setTimerSettingsFocus(focus);
      onOpenTimerSettings(focus);
    },
    [onCloseHub, onOpenTimerSettings],
  );
  const openSessionSettings = useCallback(
    () => openTimerSettings("goal"),
    [openTimerSettings],
  );
  const openSubtaskSettings = useCallback(
    () => openTimerSettings("subtask"),
    [openTimerSettings],
  );
  const openMenu = useCallback(() => openPanel("menu"), [openPanel]);
  const openStats = useCallback(() => openPanel("stats"), [openPanel]);
  const openSettings = useCallback(() => openPanel("settings"), [openPanel]);
  const openPlaylist = useCallback(() => openPanel("playlist"), [openPanel]);

  const closeEverything = useCallback(() => {
    setPanel(null);
    onCloseHub();
    onCloseTimerSettings();
  }, [onCloseHub, onCloseTimerSettings]);

  /* ---- Mini window ----------------------------------------------------- */

  const { autostart } = preferences;
  useEffect(() => void setAutostart(autostart), [autostart]);

  // The countdown needs a goal, so choosing it without one first asks for it.
  const [timerAwaitsGoal, setTimerAwaitsGoal] = useState(false);

  // Panels and the goal field need room, so a tiny window grows for them and
  // shrinks back afterwards.
  const { miniSize, miniCorner, miniSnap, miniGap } = preferences;
  const wantedView: WindowView = !windowPinned
    ? "full"
    : anyPanelOpen || timerAwaitsGoal
      ? "large"
      : miniSize;
  const hasCompanion = preferences.companion !== "none";
  const layout = useMemo(
    () =>
      wantedView === "full"
        ? null
        : miniLayout(wantedView, {
            hasCompanion,
            corner: miniCorner,
            snap: miniSnap,
            gap: miniGap,
          }),
    [hasCompanion, miniCorner, miniGap, miniSnap, wantedView],
  );
  const view = useMiniWindow({
    view: wantedView,
    layout,
    shellRef,
    onError: onWindowError ?? ignoreError,
  });
  const compactSize = view === "small" || view === "pill" ? view : null;
  const roomy = compactSize === null;

  const [lifted, setLifted] = useState(false);
  useWindowDrag(shellRef, windowPinned);
  useEffect(
    () =>
      onWindowCue((cue) => {
        setLifted(cue.kind === "lifted");
        if (cue.kind === "landed" && cue.corner) {
          updatePreferences({ miniCorner: cue.corner });
        }
      }),
    [updatePreferences],
  );

  const chooseSize = useCallback(
    (size: MiniSize) => {
      closeEverything();
      setTimerAwaitsGoal(false);
      updatePreferences({ miniSize: size });
      if (!windowPinned) void onSetWindowPinned(true);
    },
    [closeEverything, onSetWindowPinned, updatePreferences, windowPinned],
  );
  const shrinkWindow = useCallback(
    () => chooseSize(stepSize(miniSize, 1)),
    [chooseSize, miniSize],
  );
  const growWindow = useCallback(
    () => chooseSize(stepSize(miniSize, -1)),
    [chooseSize, miniSize],
  );

  const handleContextMenu = (event: ReactMouseEvent) => {
    // Text fields keep their own menu, with Copy and Paste.
    if ((event.target as Element).closest("input, textarea")) return;
    event.preventDefault();
    if (!isTauriRuntime()) {
      openPanel("menu");
      return;
    }
    void popupWindowMenu(
      windowMenu({
        isPlaying,
        size: windowPinned ? miniSize : null,
        corner: miniCorner,
        snap: miniSnap,
        opacity: preferences.miniOpacity,
        onTogglePlay: () => void onTogglePlay(),
        onNextTrack: () => void onNext(),
        onSkipPhase:
          timerSettings.kind === "intervals" ? onSkipPhase : undefined,
        onSize: chooseSize,
        onCorner: (corner) => updatePreferences({ miniCorner: corner }),
        onSnap: (snap) => updatePreferences({ miniSnap: snap }),
        onOpacity: (opacity) => updatePreferences({ miniOpacity: opacity }),
        onFullWindow: () => void onSetWindowPinned(false),
        onCompanion: () => openPanel("companion"),
        onSettings: openSettings,
        onHide: hideWindow,
        onQuit: quitApp,
      }),
    ).catch(() => {});
  };

  const changeRate = (step: number) =>
    onPlaybackRateChange?.(
      Math.min(
        MAX_RATE,
        Math.max(MIN_RATE, Math.round((playbackRate + step) * 10) / 10),
      ),
    );

  useKeyboardShortcuts({
    onTogglePlay: () => void onTogglePlay(),
    onNext: () => void onNext(),
    onPrevious: () => void onPrevious(),
    onToggleShuffle,
    onToggleLibrary: () => (hubOpen ? onCloseHub() : openHub()),
    onToggleTimer: () =>
      timerSettingsOpen ? onCloseTimerSettings() : openTimerSettings(),
    onToggleStats: () => togglePanel("stats"),
    onToggleAmbient: () => togglePanel("ambient"),
    onToggleThoughts: () => togglePanel("thoughts"),
    onToggleSettings: () => togglePanel("settings"),
    onToggleShortcuts: () => togglePanel("shortcuts"),
    onToggleCompanion: () => togglePanel("companion"),
    onToggleWindow: () => void onSetWindowPinned(!windowPinned),
    onCycleSize: () => chooseSize(windowPinned ? cycleSize(miniSize) : miniSize),
    onNextCorner: () => {
      if (windowPinned) updatePreferences({ miniCorner: nextCorner(miniCorner) });
    },
    onSpeedUp: () => changeRate(0.1),
    onSpeedDown: () => changeRate(-0.1),
    onEscape: () => {
      setTimerAwaitsGoal(false);
      closeEverything();
    },
  });

  const menuItems: MainMenuItem[] = [
    { id: "hub", icon: "library", label: "Biblioteka", shortcut: "L", onSelect: openHub },
    { id: "timer", icon: "target", label: "Ustaw sesję", shortcut: "T", onSelect: openSessionSettings },
    { id: "ambient", icon: "rain", label: "Dźwięki tła", shortcut: "A", onSelect: () => openPanel("ambient") },
    { id: "thoughts", icon: "bulb", label: "Zaparkuj myśl", shortcut: "M", onSelect: () => openPanel("thoughts") },
    { id: "stats", icon: "chart-bar", label: "Statystyki", shortcut: "S", onSelect: openStats },
    { id: "companion", icon: "paw", label: "Towarzysz", shortcut: "K", onSelect: () => openPanel("companion") },
    { id: "settings", icon: "settings", label: "Ustawienia", shortcut: ",", onSelect: openSettings },
    { id: "shortcuts", icon: "keyboard", label: "Skróty klawiszowe", shortcut: "?", onSelect: () => openPanel("shortcuts") },
  ];

  /* ---- Session --------------------------------------------------------- */

  const [goalFocusRequest, setGoalFocusRequest] = useState(0);
  const timerMinutes = timerSettings.durationMinutes ?? 25;

  const handleSelectMode = useCallback(
    (kind: TimerKind) => {
      setTimerAwaitsGoal(false);
      if (kind === "timer" && !timerSettings.goal.trim()) {
        setTimerAwaitsGoal(true);
        setGoalFocusRequest((request) => request + 1);
        return;
      }
      onChangeTimerSettings({
        ...timerSettings,
        kind,
        durationMinutes:
          kind === "infinite"
            ? null
            : kind === "timer"
              ? (timerSettings.durationMinutes ?? 25)
              : timerSettings.workDurationMinutes,
      });
    },
    [onChangeTimerSettings, timerSettings],
  );

  const handleGoalCommit = useCallback(
    (goal: string) => {
      setTimerAwaitsGoal(false);
      onChangeTimerSettings({
        ...timerSettings,
        goal,
        ...(timerAwaitsGoal
          ? {
              kind: "timer" as const,
              durationMinutes: timerSettings.durationMinutes ?? 25,
            }
          : {}),
      });
    },
    [onChangeTimerSettings, timerAwaitsGoal, timerSettings],
  );

  const handleMiniGoalsChange = useCallback(
    (items: MiniGoal[]) =>
      onChangeTimerSettings({
        ...timerSettings,
        [isBreak ? "breakMiniGoals" : "miniGoals"]: items,
      }),
    [isBreak, onChangeTimerSettings, timerSettings],
  );

  const handlePromoteThought = useCallback(
    (thought: ParkedThought) => {
      onChangeTimerSettings({
        ...timerSettings,
        miniGoals: [
          ...timerSettings.miniGoals,
          { id: thought.id, text: thought.text, completed: false },
        ],
      });
      removeThought(thought.id);
    },
    [onChangeTimerSettings, removeThought, timerSettings],
  );

  const handleDailyGoal = useCallback((minutes: number) => {
    setDailyGoalMinutes(minutes);
    saveDailyGoalMinutes(minutes);
  }, []);

  const handleTrayQuickPomodoro = () => {
    onChangeTimerSettings({
      ...timerSettings,
      kind: "intervals",
      durationMinutes: 25,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
    });
    const focusTrack =
      tracks.find(
        (track) => track.source === "youtube" && track.category === "LOFI",
      ) ?? tracks[0];
    if (focusTrack) onSelectTrack(focusTrack.id, true);
    void onSetWindowPinned(true);
    openSessionSettings();
  };
  const trayQuickPomodoroRef = useRef(handleTrayQuickPomodoro);
  useEffect(() => {
    trayQuickPomodoroRef.current = handleTrayQuickPomodoro;
  });

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      const stop = await listen("tray-quick-pomodoro", () => {
        if (!cancelled) trayQuickPomodoroRef.current();
      });
      if (cancelled) stop();
      else unlisten = stop;
    })();
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  /* ---- Music ----------------------------------------------------------- */

  const playlistTracks = useMemo(
    () => resolvePlaylistTracks(currentTrack, tracks),
    [currentTrack, tracks],
  );
  const hasPlaylist = Boolean(
    currentTrack &&
      (currentTrack.playlistId ||
        currentTrack.providerKind === "playlist" ||
        currentTrack.providerKind === "album" ||
        playlistTracks.length > 1),
  );
  const handleHubSelectTrack = useCallback(
    (trackId: string) => void onSelectTrack(trackId, true),
    [onSelectTrack],
  );
  const profileName =
    profiles.find((profile) => profile.id === activeProfileId)?.name ??
    "Default profile";

  const breakGoals = timerSettings.breakMiniGoals?.length
    ? timerSettings.breakMiniGoals
    : DEFAULT_BREAK_MINI_GOALS;
  const todaySeconds = analyticsSummary?.todaySeconds ?? 0;
  const perch = useMemo(
    () => (roomy ? remotePlayerPerch(currentTrack, view) : null),
    [currentTrack, roomy, view],
  );
  // Flush against two edges of the screen only the inner corner is round.
  const flush = miniSnap && !miniGap && !lifted && view !== "pill";

  return (
    <div
      ref={shellRef}
      className={[
        "focus-shell",
        `mode-${mode}`,
        `view-${view}`,
        view === "full" ? "" : "is-window-pinned",
        view !== "full" && flush ? "is-flush" : "",
        hasCompanion ? "has-companion" : "",
        isPlaying ? "is-playing" : "",
        uiIdle ? "is-ui-idle" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-corner={miniCorner}
      style={
        windowPinned && away && preferences.miniOpacity < 1
          ? { opacity: preferences.miniOpacity }
          : undefined
      }
      onContextMenu={handleContextMenu}
    >
      {view === "pill" ? null : (
        <Scene
          elapsed={elapsed}
          settings={timerSettings}
          phase={phase}
          terrain={terrain}
          drifting={preferences.backgroundMotion}
          snowy={occasion?.snow}
          shades={shades}
        />
      )}
      <SceneLife
        view={view}
        terrain={terrain}
        starry={isNight}
        preferences={preferences}
        day={day}
        lateNight={lateNight}
        occasion={occasion}
        isPlaying={isPlaying}
        phase={phase}
        miniGoals={timerSettings.miniGoals}
        listShown={(isBreak ? breakGoals : timerSettings.miniGoals).length > 0}
        dailyGoalReached={todaySeconds >= dailyGoalMinutes * 60}
        perch={perch}
        keepsakes={keepsakes}
        onKeepsakes={updateKeepsakes}
      />

      {compactSize ? (
        <MiniPlayer
          size={compactSize}
          elapsed={elapsed}
          settings={timerSettings}
          phase={phase}
          isPlaying={isPlaying}
          note={
            error ??
            (isBreak
              ? "Odejdź na chwilę od ekranu"
              : timerSettings.goal || currentTrack?.title || "Dodaj muzykę")
          }
          onTogglePlay={onTogglePlay}
          onNext={onNext}
          onPrevious={onPrevious}
          onGrow={growWindow}
          onShrink={shrinkWindow}
        />
      ) : (
        <>
          <header className="focus-top">
            <FocusStatsBadge
              streakDays={analyticsSummary?.streakDays ?? 0}
              todaySeconds={todaySeconds}
              dailyGoalMinutes={dailyGoalMinutes}
              onOpen={openStats}
            />
            <HeaderControls
              windowPinned={windowPinned}
              volume={volume}
              onVolume={onVolume}
              onSetWindowPinned={onSetWindowPinned}
              onShrink={shrinkWindow}
              onOpenHub={openHub}
              onOpenMobileMenu={openMenu}
              mobileMenuOpen={panel === "menu"}
            />
          </header>

          <main className="focus-center">
            <SessionClock
              elapsed={elapsed}
              settings={timerSettings}
              phase={phase}
              onSelectMode={handleSelectMode}
              onOpenSettings={openSessionSettings}
              onRestartPhase={onRestartPhase}
              onSkipPhase={
                timerSettings.kind === "intervals" ? onSkipPhase : undefined
              }
            />

            {isBreak ? (
              <p className="break-note">Odejdź na chwilę od ekranu.</p>
            ) : (
              <GoalLine
                settings={timerSettings}
                focusRequest={goalFocusRequest}
                hint={
                  timerAwaitsGoal
                    ? `Wpisz cel, a włączę minutnik na ${timerMinutes} ${pluralPl(timerMinutes, "minutę", "minuty", "minut")}.`
                    : undefined
                }
                onCommit={handleGoalCommit}
                onOpenDetails={openSessionSettings}
              />
            )}

            <section
              className={
                view !== "full"
                  ? "focus-mini-goals focus-mini-goals--pinned"
                  : "focus-mini-goals focus-mini-goals--desktop"
              }
              aria-label={isBreak ? "Break subtasks" : "Subtasks"}
            >
              <MiniGoalChecklist
                items={isBreak ? breakGoals : timerSettings.miniGoals}
                mainGoal={isBreak ? "Czas na przerwę" : timerSettings.goal}
                userAboutMe={timerSettings.userAboutMe}
                workDurationMinutes={timerSettings.workDurationMinutes}
                label={isBreak ? "Pomysły na przerwę" : "Subtasks"}
                isBreakPhase={isBreak}
                onAddClick={isBreak ? undefined : openSubtaskSettings}
                onChange={handleMiniGoalsChange}
              />
            </section>
          </main>

          <footer className="focus-bottom">
            <TrackMetaDisplay
              currentTrack={currentTrack}
              isFavorite={
                currentTrack !== null && favoriteTrackIds.includes(currentTrack.id)
              }
              categoryStatus={categoryStatus}
              currentCategory={currentCategory}
              hasPlaylist={hasPlaylist}
              playlistTrackCount={playlistTracks.length}
              onOpenPlaylistModal={openPlaylist}
              onOpenHub={openHub}
              onOpenAiSetup={openSettings}
              onToggleFavorite={onToggleFavorite}
              onRequestCategory={requestCategory}
            />

            <PlaybackControls
              isPlaying={isPlaying}
              progress={progress}
              duration={duration}
              onTogglePlay={onTogglePlay}
              onNext={onNext}
              onPrevious={onPrevious}
              onSeek={onSeek}
              shuffleEnabled={shuffleEnabled}
              onToggleShuffle={onToggleShuffle}
            />

            <div className="focus-tools">
              <button
                type="button"
                className={ambient.audible ? "icon-btn is-active" : "icon-btn"}
                aria-label="Dźwięki tła"
                aria-haspopup="dialog"
                aria-expanded={panel === "ambient"}
                data-tip="Dźwięki tła"
                data-tip-key="A"
                onClick={() => togglePanel("ambient")}
              >
                <Icon name="rain" size={18} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={
                  thoughts.length > 0
                    ? `Zaparkowane myśli: ${thoughts.length}`
                    : "Zaparkuj myśl"
                }
                aria-haspopup="dialog"
                aria-expanded={panel === "thoughts"}
                data-tip="Zaparkuj myśl"
                data-tip-key="M"
                onClick={() => togglePanel("thoughts")}
              >
                <Icon name="bulb" size={18} />
                {thoughts.length > 0 ? (
                  <span className="count-badge" aria-hidden="true">
                    {thoughts.length}
                  </span>
                ) : null}
              </button>
              {onPlaybackRateChange ? (
                <SpeedControl rate={playbackRate} onChange={onPlaybackRateChange} />
              ) : null}
              <VolumeSlider label="Volume" volume={volume} onVolume={onVolume} />
            </div>
          </footer>
        </>
      )}

      {isRemoteTrack(currentTrack) ? (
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

      <PlaylistTracksModal
        open={roomy && panel === "playlist"}
        onClose={closePanel}
        playlistTitle={
          currentTrack?.playlistTitle ||
          (currentTrack?.providerKind === "playlist"
            ? currentTrack.title
            : undefined)
        }
        tracks={playlistTracks}
        currentTrackId={currentTrackId}
        onSelectTrack={onSelectTrack}
        favoriteTrackIds={favoriteTrackIds}
        onToggleFavorite={onToggleFavorite}
      />

      <Suspense fallback={null}>
        {opened.hub ? (
          <HubPanel
            open={roomy && hubOpen}
            onClose={onCloseHub}
            tracks={tracks}
            activeProfileName={profileName}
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
            userAboutMe={timerSettings.userAboutMe}
            onSelectProfile={onSelectProfile}
            onCreateProfile={onCreateProfile}
            onDeleteProfile={onDeleteProfile}
            onUserAboutMeChange={onUserAboutMeChange}
          />
        ) : null}
        {opened.timer ? (
          <TimerSettingsPanel
            open={roomy && timerSettingsOpen}
            settings={timerSettings}
            initialFocus={timerSettingsFocus}
            onClose={onCloseTimerSettings}
            onChange={onChangeTimerSettings}
          />
        ) : null}
        {opened.menu ? (
          <MainMenu
            open={roomy && panel === "menu"}
            items={menuItems}
            onClose={closePanel}
          />
        ) : null}
        {opened.ambient ? (
          <AmbientPanel
            open={roomy && panel === "ambient"}
            levels={ambient.levels}
            followsMusic={preferences.ambientFollowsMusic}
            onLevel={ambient.setLevel}
            onSilence={ambient.silence}
            onFollowsMusic={(ambientFollowsMusic) =>
              updatePreferences({ ambientFollowsMusic })
            }
            onClose={closePanel}
          />
        ) : null}
        {opened.thoughts ? (
          <ThoughtsPanel
            open={roomy && panel === "thoughts"}
            thoughts={thoughts}
            onPark={parkThought}
            onRemove={removeThought}
            onPromote={handlePromoteThought}
            onClose={closePanel}
          />
        ) : null}
        {opened.stats ? (
          <StatsPanel
            open={roomy && panel === "stats"}
            store={analyticsStore ?? EMPTY_ANALYTICS}
            todaySeconds={todaySeconds}
            streakDays={analyticsSummary?.streakDays ?? 0}
            dailyGoalMinutes={dailyGoalMinutes}
            onClose={closePanel}
          />
        ) : null}
        {opened.settings ? (
          <SettingsPanel
            open={roomy && panel === "settings"}
            preferences={preferences}
            timerSettings={timerSettings}
            dailyGoalMinutes={dailyGoalMinutes}
            onPreferences={updatePreferences}
            onTimerSettings={onChangeTimerSettings}
            onPlayCue={onPlayCue}
            onDailyGoal={handleDailyGoal}
            onClose={closePanel}
          />
        ) : null}
        {opened.shortcuts ? (
          <ShortcutsPanel
            open={roomy && panel === "shortcuts"}
            onClose={closePanel}
          />
        ) : null}
        {opened.companion ? (
          <CompanionPanel
            open={roomy && panel === "companion"}
            preferences={preferences}
            totalFocusSeconds={totalFocusSeconds(analyticsStore)}
            keepsakes={keepsakes}
            onPreferences={updatePreferences}
            onClose={closePanel}
          />
        ) : null}
      </Suspense>

      {error && roomy ? (
        <div className="error-toast" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="icon-btn icon-btn--small"
            aria-label="Dismiss error"
            onClick={onClearError ?? onRefresh}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ) : null}

      <TooltipHost />
    </div>
  );
}

const EMPTY_ANALYTICS = createDefaultAnalyticsStore();
const ignoreError = () => {};

function totalFocusSeconds(store: FocusAnalyticsStore | undefined): number {
  return Object.values(store?.history ?? {}).reduce(
    (sum, { focusTimeSeconds }) => sum + focusTimeSeconds,
    0,
  );
}

/** The part of a remote player that lies above the footer (see styles.css). */
function remotePlayerPerch(track: Track | null, view: WindowView): Perch | null {
  const isList =
    track?.providerKind === "playlist" || track?.providerKind === "album";
  const height =
    track?.source === "spotify" && !isList
      ? 80
      : track?.source === "soundcloud"
        ? 166
        : 0;
  if (height === 0) return null;
  return {
    width: 315,
    height,
    right: view === "full" ? 28 : 14,
    bottom: FOOTER_HEIGHT[view],
  };
}

/**
 * Remembers which panels were opened at least once. They stay mounted after
 * that, so their exit animation can play.
 */
function useOpenedOnce<K extends string>(
  open: Record<K, boolean>,
): Record<K, boolean> {
  const openedRef = useRef(open);
  for (const key of Object.keys(open) as K[]) {
    if (open[key] && !openedRef.current[key]) {
      openedRef.current = { ...openedRef.current, [key]: true };
    }
  }
  return openedRef.current;
}
