import { useCallback, useEffect, useRef, useState } from "react";
import { FocusPlayer } from "./components";
import { useAudioLibrary } from "./hooks/useAudioLibrary";
import { ensureWindowsAutostart } from "./lib/autostart";
import {
  isWindowPinAvailable,
  restoreWindowPin,
  setWindowPinned as setNativeWindowPinned,
} from "./lib/window";
import "./styles.css";

function App() {
  const player = useAudioLibrary();
  /**
   * Seed with "is pinning even possible here", read synchronously.
   *
   * Pinning is the DEFAULT in the desktop shell: every launch parks the window
   * in the top-right corner as a 360x420 always-on-top widget. The async native
   * restore cannot be awaited before the first render, so seeding from the
   * persisted preference made a returning user see one frame of the full player
   * (or a full-size window with the chrome-less pinned layout) before the window
   * shrank and flew to the corner.
   *
   * In a browser there is no native window, so the flag is seeded `false` and
   * the pinned layout never renders.
   */
  const [windowPinned, setWindowPinnedState] = useState(isWindowPinAvailable);

  useEffect(() => {
    void ensureWindowsAutostart().catch(() => {
      // Autostart is optional; a policy-restricted Windows profile must not
      // prevent the player from opening.
    });
  }, []);

  /**
   * Ref-guarded native pin state.
   *
   * `restoreWindowPin()` is async, so its result can land AFTER the user has
   * already toggled the pin. Unconditionally applying it then made the UI snap
   * back to a state the user had just changed (e.g. they unpinned, and the
   * startup restore finished and re-pinned the layout behind their back). The
   * user intent wins: once any toggle happens, the startup restore is
   * superseded.
   */
  const windowPinIntentRef = useRef(false);

  useEffect(() => {
    let active = true;
    void restoreWindowPin().then((pinned) => {
      if (!active || windowPinIntentRef.current) return;
      setWindowPinnedState(pinned);
    });

    return () => {
      active = false;
    };
  }, []);

  const handleSetWindowPinned = useCallback(
    async (pinned: boolean) => {
      windowPinIntentRef.current = true;
      try {
        await setNativeWindowPinned(pinned);
        setWindowPinnedState(pinned);
      } catch (error) {
        player.setError(error instanceof Error ? error.message : String(error));
      }
    },
    [player.setError],
  );

  /**
   * Every player action below is async but is wired to a synchronous prop
   * (`onClick`, a keyboard shortcut, a `void` expression), so a rejection had
   * nowhere to go and surfaced as an unhandled promise rejection. Route them
   * all through one guard that reports via the error toast instead.
   */
  const setPlayerError = player.setError;
  const runSafely = useCallback(
    (result: Promise<unknown> | void | undefined) => {
      if (!result || typeof (result as Promise<unknown>).catch !== "function") {
        return;
      }
      void (result as Promise<unknown>).catch((error: unknown) => {
        setPlayerError(error instanceof Error ? error.message : String(error));
      });
    },
    [setPlayerError],
  );

  // PERF: stable identities so memoized children of FocusPlayer can actually
  // skip re-renders while progress/timer ticks stream through the app.
  const handleCloseHub = useCallback(
    () => player.setHubOpen(false),
    [player.setHubOpen],
  );
  const handleSelectProfile = useCallback(
    (profileId: string) => runSafely(player.switchProfile(profileId)),
    [player.switchProfile, runSafely],
  );
  const handleCreateProfile = useCallback(
    (name: string) => runSafely(player.createProfile(name)),
    [player.createProfile, runSafely],
  );
  const handleDeleteProfile = useCallback(
    (profileId: string) => runSafely(player.deleteProfile(profileId)),
    [player.deleteProfile, runSafely],
  );
  const handleUserAboutMeChange = useCallback(
    (userAboutMe: string) =>
      player.updateTimerSettings({
        ...player.timerSettings,
        userAboutMe,
      }),
    [player.timerSettings, player.updateTimerSettings],
  );
  const handleImport = useCallback(
    () => runSafely(player.importTracks()),
    [player.importTracks, runSafely],
  );
  const handleAddLink = useCallback(
    (url: string) => runSafely(player.addRemoteLink(url)),
    [player.addRemoteLink, runSafely],
  );
  const handleDropFiles = useCallback(
    (files: File[]) => runSafely(player.importDroppedFiles(files)),
    [player.importDroppedFiles, runSafely],
  );
  const handleRemoteTime = useCallback(
    (time: number) => player.onRemoteTime(time),
    [player.onRemoteTime],
  );
  const handleRemoteDuration = useCallback(
    (duration: number) => player.onRemoteDuration(duration),
    [player.onRemoteDuration],
  );
  const handleRemotePlaying = useCallback(
    (playing: boolean) => player.onRemotePlaying(playing),
    [player.onRemotePlaying],
  );
  const handleRemoteEnded = useCallback(
    () => player.onRemoteEnded(),
    [player.onRemoteEnded],
  );
  const handleRemoteError = useCallback(
    (message: string) => player.onRemoteError(message),
    [player.onRemoteError],
  );
  const handleRemoteTrackChange = useCallback(
    (info: Parameters<typeof player.onRemoteTrackChange>[0]) =>
      player.onRemoteTrackChange(info),
    [player.onRemoteTrackChange],
  );
  const handleRefresh = useCallback(() => {
    void player.refresh().catch((error: unknown) => {
      player.setError(error instanceof Error ? error.message : String(error));
    });
  }, [player.refresh, player.setError]);
  const handleOpenFolder = useCallback(
    () => runSafely(player.openMusicFolder()),
    [player.openMusicFolder, runSafely],
  );
  const handleSelectTrack = useCallback(
    (trackId: string, autoplay?: boolean) =>
      runSafely(player.selectTrack(trackId, autoplay)),
    [player.selectTrack, runSafely],
  );
  const handleRemoveTrack = useCallback(
    (track: Parameters<typeof player.removeTrack>[0]) =>
      runSafely(player.removeTrack(track)),
    [player.removeTrack, runSafely],
  );
  const handleSetFavoritesOnly = useCallback(
    (enabled: boolean) => player.setFavoritesOnly(enabled),
    [player.setFavoritesOnly],
  );
  const handleTogglePlay = useCallback(
    () => runSafely(player.togglePlay()),
    [player.togglePlay, runSafely],
  );
  const handleNext = useCallback(
    () => runSafely(player.playNext()),
    [player.playNext, runSafely],
  );
  const handlePrevious = useCallback(
    () => runSafely(player.playPrevious()),
    [player.playPrevious, runSafely],
  );
  const handleToggleRepeat = useCallback(
    () => player.toggleRepeat(),
    [player.toggleRepeat],
  );
  const handleToggleShuffle = useCallback(
    () => player.toggleShuffle(),
    [player.toggleShuffle],
  );
  const handleSeek = useCallback(
    (seconds: number) => player.seek(seconds),
    [player.seek],
  );
  const handleVolume = useCallback(
    (value: number) => player.setVolume(value),
    [player.setVolume],
  );
  const handlePlaybackRateChange = useCallback(
    (rate: number) => player.setPlaybackRate(rate),
    [player.setPlaybackRate],
  );
  const handleToggleFavorite = useCallback(
    (trackId: string) => player.toggleFavorite(trackId),
    [player.toggleFavorite],
  );
  const handlePlayQueue = useCallback(
    (queue: Parameters<typeof player.playQueue>[0], trackId: string | null) =>
      player.playQueue(queue, trackId),
    [player.playQueue],
  );
  const handleOpenTimerSettings = useCallback(
    (_focus?: "goal" | "subtask") => player.setTimerSettingsOpen(true),
    [player.setTimerSettingsOpen],
  );
  const handleCloseTimerSettings = useCallback(
    () => player.setTimerSettingsOpen(false),
    [player.setTimerSettingsOpen],
  );
  const handleTimerSettingsChange = useCallback(
    (settings: Parameters<typeof player.updateTimerSettings>[0]) =>
      player.updateTimerSettings(settings),
    [player.updateTimerSettings],
  );
  const handleClearError = useCallback(
    () => player.clearError(),
    [player.clearError],
  );
  const handleReorderTracks = useCallback(
    (sourceIndex: number, destinationIndex: number) =>
      player.reorderTracks(sourceIndex, destinationIndex),
    [player.reorderTracks],
  );
  const handleMoveTrackToProfile = useCallback(
    (trackId: string, targetProfileId: string) =>
      runSafely(player.moveTrackToProfile(trackId, targetProfileId)),
    [player.moveTrackToProfile, runSafely],
  );

  if (!player.ready) {
    return (
      <div className="boot" role="status" aria-label="Loading FocusFlow">
        <div className="boot-orb" aria-hidden="true" />
      </div>
    );
  }

  return (
    <FocusPlayer
      tracks={player.tracks}
      musicDir={player.musicDir}
      currentTrack={player.currentTrack}
      profiles={player.profiles}
      activeProfileId={player.activeProfileId}
      analyticsSummary={player.analyticsSummary}
      analyticsStore={player.analyticsStore}
      favoriteTrackIds={player.favoriteTrackIds}
      favoritesOnly={player.favoritesOnly}
      currentTrackId={player.currentTrackId}
      isPlaying={player.isPlaying}
      volume={player.volume}
      duckingMultiplier={player.duckingMultiplier}
      progress={player.progress}
      duration={player.duration}
      timerLabel={player.timerLabel}
      isTimerFinalMinute={player.isTimerFinalMinute}
      currentPhase={player.currentPhase}
      mode={player.mode}
      timerSettings={player.timerSettings}
      timerSettingsOpen={player.timerSettingsOpen}
      hubOpen={player.hubOpen}
      busy={player.busy}
      error={player.error}
      browserMode={player.browserMode}
      windowPinned={windowPinned}
      onOpenHub={player.openHub}
      onCloseHub={handleCloseHub}
      onSelectProfile={handleSelectProfile}
      onCreateProfile={handleCreateProfile}
      onDeleteProfile={handleDeleteProfile}
      onUserAboutMeChange={handleUserAboutMeChange}
      onImport={handleImport}
      onAddLink={handleAddLink}
      onDropFiles={handleDropFiles}
      remoteSeekRequest={player.remoteSeekRequest}
      onRemoteTime={handleRemoteTime}
      onRemoteDuration={handleRemoteDuration}
      onRemotePlaying={handleRemotePlaying}
      onRemoteEnded={handleRemoteEnded}
      onRemoteError={handleRemoteError}
      onRemoteTrackChange={handleRemoteTrackChange}
      onRefresh={handleRefresh}
      onOpenFolder={handleOpenFolder}
      onSelectTrack={handleSelectTrack}
      onRemoveTrack={handleRemoveTrack}
      onSetFavoritesOnly={handleSetFavoritesOnly}
      onTogglePlay={handleTogglePlay}
      onNext={handleNext}
      onPrevious={handlePrevious}
      shuffleEnabled={player.shuffleEnabled}
      onToggleShuffle={handleToggleShuffle}
      repeatEnabled={player.repeatEnabled}
      onToggleRepeat={handleToggleRepeat}
      onSeek={handleSeek}
      onVolume={handleVolume}
      playbackRate={player.playbackRate}
      onPlaybackRateChange={handlePlaybackRateChange}
      onToggleFavorite={handleToggleFavorite}
      onPlayQueue={handlePlayQueue}
      onOpenTimerSettings={handleOpenTimerSettings}
      onCloseTimerSettings={handleCloseTimerSettings}
      onTimerSettingsChange={handleTimerSettingsChange}
      onClearError={handleClearError}
      onSetWindowPinned={handleSetWindowPinned}
      onReorderTracks={handleReorderTracks}
      onMoveTrackToProfile={handleMoveTrackToProfile}
    />
  );
}

export default App;
