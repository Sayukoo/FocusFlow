import { memo, useMemo, useState, type DragEvent, type ReactElement } from "react";
import type { TrackCategory } from "../../lib/gemini";
import type { MusicProfile } from "../../lib/profiles";
import type { FocusMode, PlaybackQueue, Track } from "../../types";
import { MusicLibrary } from "../library/MusicLibrary";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { ProfileChips } from "./ProfileChips";

interface HubPanelProps {
  open: boolean;
  onClose: () => void;
  // Music library
  tracks: Track[];
  activeProfileName: string;
  currentTrackCategory: TrackCategory | null;
  currentTrackId: string | null;
  favoriteTrackIds: string[];
  favoritesOnly: boolean;
  musicDir: string;
  busy: boolean;
  onImport: () => void;
  onAddLink: (url: string) => void;
  onDropFiles: (files: File[]) => void;
  onOpenFolder: () => void;
  onSelectTrack: (trackId: string) => void;
  onRemoveTrack: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onPlayQueue: (queue: PlaybackQueue, trackId: string | null) => void;
  onReorderTracks?: (sourceIndex: number, destinationIndex: number) => void;
  onMoveTrackToProfile?: (trackId: string, targetProfileId: string) => void;
  // Profiles
  profiles: MusicProfile[];
  activeProfileId: string;
  userAboutMe?: string;
  onSelectProfile: (profileId: string) => void | Promise<void>;
  onCreateProfile?: (name: string) => void | Promise<void>;
  onDeleteProfile?: (profileId: string) => void | Promise<void>;
  onUserAboutMeChange?: (userAboutMe: string) => void;
}

const TRACK_DRAG_TYPE = "application/x-focusflow-track-id";

const CATEGORIES: Array<{
  theme: FocusMode;
  fallbackId: string;
  name: string;
  tip: string;
}> = [
  {
    theme: "deep",
    fallbackId: "deep-work",
    name: "Chillowe",
    tip: "Lo-fi, ambient, spokojna muzyka",
  },
  {
    theme: "energizing",
    fallbackId: "energizing",
    name: "Energetyczne",
    tip: "Phonk, rave, elektronika",
  },
];

/** Library drawer: whose music, then the music itself. */
export const HubPanel = memo(
  function HubPanel({
    open,
    onClose,
    tracks,
    activeProfileName,
    currentTrackCategory,
    currentTrackId,
    favoriteTrackIds,
    favoritesOnly,
    musicDir,
    busy,
    onImport,
    onAddLink,
    onDropFiles,
    onOpenFolder,
    onSelectTrack,
    onRemoveTrack,
    onToggleFavorite,
    onPlayQueue,
    onReorderTracks,
    onMoveTrackToProfile,
    profiles,
    activeProfileId,
    userAboutMe,
    onSelectProfile,
    onCreateProfile,
    onDeleteProfile,
    onUserAboutMeChange,
  }: HubPanelProps): ReactElement {
    const [dropTarget, setDropTarget] = useState<FocusMode | null>(null);

    const customProfiles = useMemo(
      () => profiles.filter((profile) => profile.kind === "custom"),
      [profiles],
    );
    const activeProfile = profiles.find(
      (profile) => profile.id === activeProfileId,
    );
    const activeCategory: FocusMode | null =
      activeProfile?.kind === "custom"
        ? null
        : activeProfile?.theme === "energizing" ||
            activeProfileId === "energizing"
          ? "energizing"
          : "deep";

    const selectCategory = (theme: FocusMode, fallbackId: string) => {
      const target =
        profiles.find(
          (profile) => profile.theme === theme && profile.kind === "builtin",
        ) ?? profiles.find((profile) => profile.theme === theme);
      void onSelectProfile(target?.id ?? fallbackId);
    };

    const handleDragOver = (event: DragEvent, theme: FocusMode) => {
      const { types } = event.dataTransfer;
      if (!types.includes(TRACK_DRAG_TYPE) && !types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDropTarget(theme);
    };

    const handleDrop = (
      event: DragEvent,
      theme: FocusMode,
      fallbackId: string,
    ) => {
      event.preventDefault();
      setDropTarget(null);
      if (event.dataTransfer.files?.length > 0) {
        selectCategory(theme, fallbackId);
        onDropFiles([...event.dataTransfer.files]);
        return;
      }
      const trackId = event.dataTransfer.getData(TRACK_DRAG_TYPE);
      if (trackId) onMoveTrackToProfile?.(trackId, fallbackId);
    };

    const owner =
      activeCategory === null
        ? (activeProfile?.name ?? "Profil")
        : CATEGORIES.find(({ theme }) => theme === activeCategory)?.name;

    return (
      <Sheet
        open={open}
        onClose={onClose}
        variant="drawer"
        className="hub-panel"
        label="Biblioteka"
        title={
          <>
            <h2>Biblioteka</h2>
            <span className="sheet-subtitle">{`FocusFlow · ${owner}`}</span>
          </>
        }
        closeLabel="Close hub"
        actions={
          <button
            type="button"
            className="icon-btn"
            aria-label="Open folder in Explorer"
            data-tip={musicDir ? `Otwórz folder ${musicDir}` : "Otwórz folder"}
            disabled={busy}
            onClick={onOpenFolder}
          >
            <Icon name="folder-open" size={20} />
          </button>
        }
      >
        <div className="hub-owners">
          <div
            className="segmented"
            role="radiogroup"
            aria-label="Kategoria muzyki"
          >
            {CATEGORIES.map(({ theme, fallbackId, name, tip }) => (
              <button
                key={theme}
                type="button"
                role="radio"
                className={[
                  activeCategory === theme ? "is-active" : "",
                  dropTarget === theme ? "is-drop-target" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-checked={activeCategory === theme}
                aria-label={`Kategoria ${name}`}
                data-tip={tip}
                onClick={() => selectCategory(theme, fallbackId)}
                onDragEnter={(event) => handleDragOver(event, theme)}
                onDragOver={(event) => handleDragOver(event, theme)}
                onDragLeave={() => setDropTarget(null)}
                onDrop={(event) => handleDrop(event, theme, fallbackId)}
              >
                {name}
              </button>
            ))}
          </div>
          <ProfileChips
            profiles={customProfiles}
            activeProfileId={activeProfileId}
            onSelect={onSelectProfile}
            onCreate={onCreateProfile}
            onDelete={onDeleteProfile}
          />
        </div>

        <MusicLibrary
          tracks={tracks}
          activeProfileName={activeProfileName}
          currentTrackCategory={currentTrackCategory}
          currentTrackId={currentTrackId}
          favoriteTrackIds={favoriteTrackIds}
          favoritesOnly={favoritesOnly}
          busy={busy}
          userAboutMe={userAboutMe}
          onUserAboutMeChange={onUserAboutMeChange}
          onImport={onImport}
          onAddLink={onAddLink}
          onDropFiles={onDropFiles}
          onSelect={onSelectTrack}
          onRemove={onRemoveTrack}
          onToggleFavorite={onToggleFavorite}
          onPlayQueue={onPlayQueue}
          onReorderTracks={onReorderTracks}
          onMoveTrackToProfile={onMoveTrackToProfile}
        />
      </Sheet>
    );
  },
  // PERF: a closed drawer ignores every change except being opened.
  (previous, next) =>
    (!previous.open && !next.open) ||
    (Object.keys(next) as Array<keyof HubPanelProps>).every((key) =>
      Object.is(previous[key], next[key]),
    ),
);
