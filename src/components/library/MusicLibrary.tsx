import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { resolvePlaylistTracks } from "../../lib/audio";
import { pluralPl, tracksLabel } from "../../lib/format";
import { getTrackCategory, type TrackCategory } from "../../lib/gemini";
import { matchesQuery } from "../../lib/search";
import type { PlaybackQueue, Track } from "../../types";
import { Icon } from "../ui/Icon";
import { Thumbnail } from "../ui/Thumbnail";
import { LibraryDropzone } from "./LibraryDropzone";
import { formatCategory, TrackCard } from "./TrackCard";

interface PlaylistGroup {
  id: string;
  title: string;
  author?: string;
  thumbnail?: string;
  tracks: Track[];
}

/**
 * Body of the library drawer; `HubPanel` provides the header and profiles.
 */
interface MusicLibraryProps {
  tracks: Track[];
  activeProfileName: string;
  currentTrackCategory: TrackCategory | null;
  currentTrackId: string | null;
  favoriteTrackIds: string[];
  favoritesOnly: boolean;
  busy: boolean;
  userAboutMe?: string;
  onUserAboutMeChange?: (userAboutMe: string) => void;
  onImport: () => void;
  onAddLink: (url: string) => void;
  onDropFiles: (files: File[]) => void;
  onSelect: (trackId: string) => void;
  onRemove: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onPlayQueue: (queue: PlaybackQueue, trackId: string | null) => void;
  onReorderTracks?: (sourceIndex: number, destinationIndex: number) => void;
  onMoveTrackToProfile?: (trackId: string, targetProfileId: string) => void;
}

type LibraryTab =
  | "featured"
  | "playlists"
  | "genres"
  | "favorites"
  | "recent"
  | "about";
type GenreFilter = TrackCategory | "all" | "uncategorized";

const TABS: Array<[LibraryTab, string]> = [
  ["featured", "Wszystkie"],
  ["playlists", "Playlisty"],
  ["genres", "Gatunki"],
  ["favorites", "Ulubione"],
  ["recent", "Ostatnie"],
  ["about", "O mnie"],
];

export const MusicLibrary = memo(function MusicLibrary({
  tracks,
  activeProfileName,
  currentTrackCategory,
  currentTrackId,
  favoriteTrackIds,
  favoritesOnly,
  busy,
  userAboutMe,
  onUserAboutMeChange,
  onImport,
  onAddLink,
  onDropFiles,
  onSelect,
  onRemove,
  onToggleFavorite,
  onPlayQueue,
  onReorderTracks,
  onMoveTrackToProfile,
}: MusicLibraryProps) {
  const [activeTab, setActiveTab] = useState<LibraryTab>(
    favoritesOnly ? "favorites" : "featured",
  );
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query.trim());
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(
    null,
  );
  const [genreFilter, setGenreFilter] = useState<GenreFilter>("all");
  const [draftAboutMe, setDraftAboutMe] = useState(userAboutMe ?? "");
  const [justSaved, setJustSaved] = useState(false);
  const savedTimer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    };
  }, []);

  // Drag & drop reordering state
  const [draggedTrackIndex, setDraggedTrackIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [dropPlacement, setDropPlacement] = useState<"before" | "after" | null>(null);

  // Order can only change where the list shows the real, complete order.
  const canReorder = activeTab === "featured" && deferredQuery === "";

  const handleDragEnd = useCallback(() => {
    setDraggedTrackIndex(null);
    setDropTargetIndex(null);
    setDropPlacement(null);
  }, []);

  const handleDragOver = useCallback(
    (event: React.DragEvent<HTMLElement>, index: number) => {
      if (draggedTrackIndex === null || !canReorder) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";

      if (draggedTrackIndex === index) {
        if (dropTargetIndex !== null) setDropTargetIndex(null);
        if (dropPlacement !== null) setDropPlacement(null);
        return;
      }

      const rect = event.currentTarget.getBoundingClientRect();
      const relY = event.clientY - rect.top;
      const placement = relY < rect.height / 2 ? "before" : "after";

      if (dropTargetIndex !== index || dropPlacement !== placement) {
        setDropTargetIndex(index);
        setDropPlacement(placement);
      }
    },
    [canReorder, draggedTrackIndex, dropPlacement, dropTargetIndex],
  );

  const handleDragLeave = useCallback((event: React.DragEvent<HTMLElement>) => {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    setDropTargetIndex(null);
    setDropPlacement(null);
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLElement>, index: number) => {
      event.preventDefault();
      if (
        draggedTrackIndex !== null &&
        onReorderTracks &&
        canReorder &&
        draggedTrackIndex !== index
      ) {
        const rect = event.currentTarget.getBoundingClientRect();
        const relY = event.clientY - rect.top;
        let targetIndex = relY < rect.height / 2 ? index : index + 1;
        if (draggedTrackIndex < targetIndex) {
          targetIndex -= 1;
        }
        if (draggedTrackIndex !== targetIndex) {
          onReorderTracks(draggedTrackIndex, targetIndex);
        }
      }
      setDraggedTrackIndex(null);
      setDropTargetIndex(null);
      setDropPlacement(null);
    },
    [canReorder, draggedTrackIndex, onReorderTracks],
  );

  useEffect(() => {
    setDraggedTrackIndex(null);
    setDropTargetIndex(null);
    setDropPlacement(null);
  }, [activeTab, activeProfileName]);

  useEffect(() => {
    setDraftAboutMe(userAboutMe ?? "");
  }, [userAboutMe]);

  const handleSaveAboutMe = () => {
    onUserAboutMeChange?.(draftAboutMe);
    setJustSaved(true);
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setJustSaved(false), 2000);
  };

  const isAboutMeChanged = draftAboutMe !== (userAboutMe ?? "");

  useEffect(() => {
    if (favoritesOnly) {
      setActiveTab("favorites");
    } else {
      setActiveTab((prev) => (prev === "favorites" ? "featured" : prev));
    }
  }, [favoritesOnly]);

  useEffect(() => {
    setActiveTab("featured");
    setGenreFilter("all");
    setExpandedPlaylistId(null);
    setQuery("");
  }, [activeProfileName]);

  const playlistGroups = useMemo((): PlaylistGroup[] => {
    const groupsMap = new Map<string, PlaylistGroup>();

    for (const track of tracks) {
      const playlistId =
        track.playlistId ||
        (track.providerKind === "playlist" || track.providerKind === "album"
          ? track.providerId
          : undefined);

      if (playlistId) {
        let group = groupsMap.get(playlistId);
        if (!group) {
          const groupTitle =
            track.playlistTitle ||
            (track.providerKind === "playlist" || track.providerKind === "album"
              ? track.title
              : `Playlista (${playlistId})`);
          group = {
            id: playlistId,
            title: groupTitle,
            author: track.author,
            thumbnail: track.thumbnailDataUrl ?? track.thumbnail,
            tracks: [],
          };
          groupsMap.set(playlistId, group);
        }

        if (track.providerKind === "playlist" || track.providerKind === "album") {
          const resolved = resolvePlaylistTracks(track, tracks);
          for (const sub of resolved) {
            if (!group.tracks.some((t) => t.id === sub.id)) {
              group.tracks.push(sub);
            }
          }
        } else if (!group.tracks.some((t) => t.id === track.id)) {
          group.tracks.push(track);
        }
      }
    }

    return Array.from(groupsMap.values());
  }, [tracks]);

  const categoryByTrack = useMemo(() => {
    return new Map(
      tracks.map((track) => [
        track.id,
        getTrackCategory(track) ??
          (track.id === currentTrackId ? currentTrackCategory : null),
      ]),
    );
  }, [currentTrackCategory, currentTrackId, tracks]);

  // PERF: Set lookups instead of Array.includes inside the render loop.
  const favoriteSet = useMemo(
    () => new Set(favoriteTrackIds),
    [favoriteTrackIds],
  );

  const genreOptions = useMemo(
    () =>
      [
        ...new Set(
          [...categoryByTrack.values()].filter(
            (category): category is TrackCategory => Boolean(category),
          ),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [categoryByTrack],
  );

  const hasUncategorizedTracks = useMemo(
    () => tracks.some((track) => !categoryByTrack.get(track.id)),
    [categoryByTrack, tracks],
  );

  useEffect(() => {
    if (activeTab !== "genres" || genreFilter === "all") return;
    const filterStillAvailable =
      genreFilter === "uncategorized"
        ? hasUncategorizedTracks
        : genreOptions.includes(genreFilter);
    if (!filterStillAvailable) setGenreFilter("all");
  }, [activeTab, genreFilter, genreOptions, hasUncategorizedTracks]);

  const visibleTracks = useMemo(() => {
    const baseTracks = tracks.filter(
      (track) =>
        (activeTab !== "favorites" || favoriteSet.has(track.id)) &&
        (deferredQuery === "" ||
          matchesQuery(`${track.title} ${track.author ?? ""}`, deferredQuery)),
    );
    if (activeTab === "genres") {
      return baseTracks
        .filter((track) => {
          const category = categoryByTrack.get(track.id);
          if (genreFilter === "all") return true;
          if (genreFilter === "uncategorized") return !category;
          return category === genreFilter;
        })
        .sort((a, b) => {
          const categoryA = categoryByTrack.get(a.id) ?? "";
          const categoryB = categoryByTrack.get(b.id) ?? "";
          return `${categoryA}${a.title}`.localeCompare(`${categoryB}${b.title}`);
        });
    }
    return activeTab === "recent" ? [...baseTracks].reverse() : baseTracks;
  }, [activeTab, categoryByTrack, deferredQuery, favoriteSet, genreFilter, tracks]);

  const selectedQueue: PlaybackQueue =
    activeTab === "favorites"
      ? { kind: "favorites" }
      : activeTab === "recent"
        ? { kind: "recent" }
        : activeTab === "genres" && genreFilter !== "all"
          ? {
              kind: "genre",
              category: genreFilter === "uncategorized" ? null : genreFilter,
            }
          : { kind: "all" };
  const playQueueLabel =
    activeTab === "favorites"
      ? "Play favorites"
      : activeTab === "recent"
        ? "Play recent tracks"
        : activeTab === "genres" && genreFilter !== "all"
          ? `Play ${
              genreFilter === "uncategorized"
                ? "uncategorized"
                : formatCategory(genreFilter)
            } tracks`
          : "Play profile tracks";

  const selectTab = useCallback((tab: LibraryTab) => {
    setActiveTab(tab);
    if (tab !== "genres") setGenreFilter("all");
  }, []);

  const handleViewPlaylist = useCallback((playlistId: string) => {
    setActiveTab("playlists");
    setExpandedPlaylistId(playlistId);
  }, []);

  const selectGenre = useCallback((category: TrackCategory) => {
    setActiveTab("genres");
    setGenreFilter(category);
  }, []);

  const currentVideoId = tracks.find((track) => track.id === currentTrackId)
    ?.videoId;
  const isCurrentTrack = (track: Track) =>
    track.id === currentTrackId ||
    Boolean(track.videoId && track.videoId === currentVideoId);

  return (
    <div className="library">
      <LibraryDropzone
        busy={busy}
        onImport={onImport}
        onAddLink={onAddLink}
        onDropFiles={onDropFiles}
      />

      <div className="tabs" role="tablist" aria-label="Music library views">
        {TABS.map(([tab, label]) => (
          <button
            type="button"
            role="tab"
            key={tab}
            aria-selected={activeTab === tab}
            aria-label={tab === "about" ? "Informacja o mnie" : undefined}
            className={activeTab === tab ? "is-active" : undefined}
            onClick={(event) => {
              selectTab(tab);
              // The row scrolls sideways in the mini window.
              event.currentTarget.scrollIntoView?.({
                block: "nearest",
                inline: "center",
              });
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "playlists" ? (
        renderPlaylists()
      ) : activeTab === "about" ? (
        <div className="about-me">
          <p className="panel-note">
            AI bierze to pod uwagę, gdy rozbija cel na podzadania. Zostaje na tym
            urządzeniu, a do Gemini trafia tylko razem z takim zapytaniem.
          </p>
          <textarea
            className="field"
            rows={8}
            maxLength={4000}
            placeholder="Na przykład: jestem programistą, po południu mam mniej energii, wolę małe kroki."
            value={draftAboutMe}
            aria-label="Informacje o mnie"
            onChange={(event) => setDraftAboutMe(event.target.value)}
          />
          <div className="about-me-footer">
            <span>{draftAboutMe.length} / 4000</span>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!isAboutMeChanged}
              onClick={handleSaveAboutMe}
            >
              {justSaved && !isAboutMeChanged ? "Zapisano" : "Zapisz"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="library-toolbar">
            <label className="search">
              <Icon name="search" size={16} />
              <input
                type="search"
                value={query}
                placeholder="Szukaj"
                aria-label="Szukaj utworu lub wykonawcy"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape" || !query) return;
                  event.preventDefault();
                  setQuery("");
                }}
              />
            </label>
            <span className="library-count">{tracksLabel(visibleTracks.length)}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={playQueueLabel}
              data-tip="Odtwarzaj tę listę"
              disabled={busy || visibleTracks.length === 0}
              onClick={() =>
                onPlayQueue(selectedQueue, visibleTracks[0]?.id ?? null)
              }
            >
              <Icon name="play" size={16} />
            </button>
          </div>

          {activeTab === "genres" ? (
            <div className="genre-filters" role="listbox" aria-label="Genres">
              <GenreOption
                label="Wszystkie"
                ariaLabel="All genres"
                selected={genreFilter === "all"}
                onSelect={() => setGenreFilter("all")}
              />
              {genreOptions.map((category) => (
                <GenreOption
                  key={category}
                  label={formatCategory(category)}
                  ariaLabel={`Filter genre ${formatCategory(category)}`}
                  selected={genreFilter === category}
                  onSelect={() => setGenreFilter(category)}
                />
              ))}
              {hasUncategorizedTracks ? (
                <GenreOption
                  label="Bez kategorii"
                  ariaLabel="Tracks without a genre"
                  selected={genreFilter === "uncategorized"}
                  onSelect={() => setGenreFilter("uncategorized")}
                />
              ) : null}
            </div>
          ) : null}

          {visibleTracks.length === 0 ? (
            <p className="empty-note">
              {deferredQuery
                ? `Nic nie pasuje do „${deferredQuery}”.`
                : activeTab === "favorites"
                  ? "Polub utwór sercem, a znajdziesz go tutaj."
                  : "Ten profil nie ma jeszcze muzyki. Wklej link albo upuść pliki powyżej."}
            </p>
          ) : (
            <div className="track-list">
              {visibleTracks.map((track, index) => (
                <TrackCard
                  key={track.id}
                  track={track}
                  index={index}
                  isDragging={draggedTrackIndex === index}
                  dropPosition={dropTargetIndex === index ? dropPlacement : null}
                  onDragStart={setDraggedTrackIndex}
                  onDragEnd={handleDragEnd}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onMoveToProfile={onMoveTrackToProfile}
                  active={track.id === currentTrackId}
                  favorite={favoriteSet.has(track.id)}
                  category={categoryByTrack.get(track.id) ?? null}
                  activeProfileName={activeProfileName}
                  busy={busy}
                  onSelect={onSelect}
                  onSelectGenre={selectGenre}
                  onToggleFavorite={onToggleFavorite}
                  onRemove={onRemove}
                  onViewPlaylist={handleViewPlaylist}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );

  function renderPlaylists() {
    if (playlistGroups.length === 0) {
      return (
        <p className="empty-note">
          Wklej powyżej link do playlisty z YouTube lub Spotify, aby zobaczyć tu
          jej utwory.
        </p>
      );
    }
    return (
      <div className="playlist-groups">
        <span className="library-count">
          {playlistGroups.length}{" "}
          {pluralPl(playlistGroups.length, "playlista", "playlisty", "playlist")}
        </span>
        {playlistGroups.map((group) => {
          const isExpanded = expandedPlaylistId === group.id;
          const queue = { kind: "playlist", playlistId: group.id } as const;
          return (
            <section key={group.id} className="playlist-group">
              <div className="track-row">
                <button
                  type="button"
                  className="track-row-main"
                  aria-expanded={isExpanded}
                  aria-label={`${isExpanded ? "Zwiń" : "Pokaż"} utwory: ${group.title}`}
                  onClick={() =>
                    setExpandedPlaylistId(isExpanded ? null : group.id)
                  }
                >
                  <Thumbnail track={group} />
                  <span className="track-row-copy">
                    <strong>{group.title}</strong>
                    <span>{tracksLabel(group.tracks.length)}</span>
                  </span>
                  <Icon
                    name="chevron-down"
                    size={16}
                    className={isExpanded ? "chevron is-open" : "chevron"}
                  />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--small"
                  aria-label={`Odtwórz playlistę ${group.title}`}
                  data-tip="Odtwórz playlistę"
                  disabled={group.tracks.length === 0}
                  onClick={() => onPlayQueue(queue, group.tracks[0].id)}
                >
                  <Icon name="play" size={14} />
                </button>
              </div>

              {isExpanded ? (
                <ul className="track-list playlist-group-tracks">
                  {group.tracks.map((track, index) => {
                    const isCurrent = isCurrentTrack(track);
                    const isFavorite = favoriteSet.has(track.id);
                    return (
                      <li
                        key={track.id}
                        className={isCurrent ? "track-row is-active" : "track-row"}
                      >
                        <button
                          type="button"
                          className="track-row-main"
                          aria-label={`Odtwórz ${track.title}`}
                          onClick={() => onPlayQueue(queue, track.id)}
                        >
                          <span className="track-row-index">
                            {isCurrent ? <Icon name="play" size={12} /> : index + 1}
                          </span>
                          <span className="track-row-copy">
                            <strong>{track.title}</strong>
                            {track.author ? <span>{track.author}</span> : null}
                          </span>
                        </button>
                        <button
                          type="button"
                          className={
                            isFavorite
                              ? "icon-btn icon-btn--small like-btn is-favorite"
                              : "icon-btn icon-btn--small like-btn"
                          }
                          aria-label={
                            isFavorite
                              ? `Usuń z ulubionych: ${track.title}`
                              : `Dodaj do ulubionych: ${track.title}`
                          }
                          aria-pressed={isFavorite}
                          onClick={() => onToggleFavorite(track.id)}
                        >
                          <Icon name={isFavorite ? "heart-filled" : "heart"} size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          );
        })}
      </div>
    );
  }
});

function GenreOption({
  label,
  ariaLabel,
  selected,
  onSelect,
}: {
  label: string;
  ariaLabel: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-label={ariaLabel}
      aria-selected={selected}
      className={selected ? "chip is-active" : "chip"}
      onClick={onSelect}
    >
      {label}
    </button>
  );
}
