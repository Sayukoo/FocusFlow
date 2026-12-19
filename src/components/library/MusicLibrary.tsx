import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolvePlaylistTracks } from "../../lib/audio";
import { getTrackCategory, type TrackCategory } from "../../lib/gemini";
import type { PlaybackQueue, Track } from "../../types";
import { cssUrl } from "../../lib/format";
import { Icon } from "../ui/Icon";
import { KaTeXTooltip } from "../ui/KaTeXTooltip";
import { LibraryDropzone } from "./LibraryDropzone";
import { TrackCard } from "./TrackCard";
import { GeminiApiKeySection } from "../settings/GeminiApiKeySection";

export interface PlaylistGroup {
  id: string;
  title: string;
  author?: string;
  thumbnail?: string;
  tracks: Track[];
  spotifyCollection?: Track;
}

/**
 * Embeddable body of the music library. The unified hub panel
 * (`src/components/hub/HubPanel.tsx`) owns the drawer chrome — overlay,
 * backdrop, header actions and the Muzyka/Profil tabs.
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

/** Single source of truth for the view order — the buttons and the arrow-key
 *  navigation must not be able to drift apart. */
const LIBRARY_TABS: ReadonlyArray<readonly [LibraryTab, string]> = [
  ["featured", "Wyróżniony"],
  ["playlists", "Playlisty"],
  ["genres", "Gatunki"],
  ["favorites", "Ulubione"],
  ["recent", "Ostatni"],
  ["about", "Informacja o mnie"],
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
  const [expandedTrackId, setExpandedTrackId] = useState<string | null>(
    currentTrackId,
  );
  const [expandedPlaylistId, setExpandedPlaylistId] = useState<string | null>(
    null,
  );
  const [genreFilter, setGenreFilter] = useState<GenreFilter>("all");
  const [draftAboutMe, setDraftAboutMe] = useState(userAboutMe ?? "");
  const aboutMeFieldRef = useRef<HTMLTextAreaElement | null>(null);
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
  // Kept in a ref so handleDrop stays referentially stable: reading the list
  // length from state would give it a new identity on every change, and these
  // handlers are passed to every memoized TrackCard.
  const tracksRefLengthRef = useRef(0);
  /**
   * Live drag state for `handleDragOver`.
   *
   * It previously listed `draggedTrackIndex` / `dropTargetIndex` /
   * `dropPlacement` as dependencies, so its identity changed every time the
   * drop indicator moved half a row — and it is handed to every memoized
   * TrackCard, so crossing each row re-rendered the whole visible list (each
   * card wrapping four buttons in `KaTeXTooltip`). `handleDrop` already solved
   * this with `tracksRefLengthRef`; this is the same treatment.
   */
  const dragStateRef = useRef({
    draggedTrackIndex,
    dropTargetIndex,
    dropPlacement,
  });
  dragStateRef.current = {
    draggedTrackIndex,
    dropTargetIndex,
    dropPlacement,
  };

  const handleDragStart = useCallback(
    (_event: React.DragEvent<HTMLElement>, _trackId: string, index: number) => {
      setDraggedTrackIndex(index);
    },
    [],
  );

  const handleDragEnd = useCallback(() => {
    setDraggedTrackIndex(null);
    setDropTargetIndex(null);
    setDropPlacement(null);
  }, []);

  const handleDragOver = useCallback(
    (event: React.DragEvent<HTMLElement>, index: number) => {
      const {
        draggedTrackIndex: dragged,
        dropTargetIndex: target,
        dropPlacement: placement,
      } = dragStateRef.current;

      if (dragged === null || activeTab !== "featured") return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";

      if (dragged === index) {
        if (target !== null) setDropTargetIndex(null);
        if (placement !== null) setDropPlacement(null);
        return;
      }

      const rect = event.currentTarget.getBoundingClientRect();
      const relY = event.clientY - rect.top;
      const next = relY < rect.height / 2 ? "before" : "after";

      if (target !== index || placement !== next) {
        setDropTargetIndex(index);
        setDropPlacement(next);
      }
    },
    [activeTab],
  );

  // Note: highlight state is NOT cleared on dragleave. The KaTeX tooltip bubble
  // is rendered through a portal on document.body, so it is not a DOM
  // descendant of the card; crossing it made `contains(related)` false and the
  // drop indicator flickered off/on during a single drag. It is cleared on
  // drop (handleDrop) and drag end (handleDragEnd) instead.
  const handleDragLeave = useCallback(() => {}, []);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLElement>, index: number) => {
      event.preventDefault();
      if (
        draggedTrackIndex !== null &&
        onReorderTracks &&
        activeTab === "featured" &&
        draggedTrackIndex !== index
      ) {
        const rect = event.currentTarget.getBoundingClientRect();
        const relY = event.clientY - rect.top;
        let targetIndex = relY < rect.height / 2 ? index : index + 1;
        if (draggedTrackIndex < targetIndex) {
          targetIndex -= 1;
        }
        // `targetIndex` can legitimately equal the list length when dropping
        // below the last row; the old `>=` guard made that a silent no-op, so
        // a track could never be moved to the end of the list.
        targetIndex = Math.max(
          0,
          Math.min(targetIndex, tracksRefLengthRef.current - 1),
        );
        if (draggedTrackIndex !== targetIndex) {
          onReorderTracks(draggedTrackIndex, targetIndex);
        }
      }
      setDraggedTrackIndex(null);
      setDropTargetIndex(null);
      setDropPlacement(null);
    },
    [activeTab, draggedTrackIndex, onReorderTracks],
  );

  useEffect(() => {
    setDraggedTrackIndex(null);
    setDropTargetIndex(null);
    setDropPlacement(null);
  }, [activeTab, activeProfileName]);

  useEffect(() => {
    const next = userAboutMe ?? "";
    // Never destroy text the user is in the middle of writing.
    //
    // This field and the Timer Settings dialog edit the SAME
    // `timerSettings.userAboutMe`, and both overlays can be open at once.
    // So: type a long draft here, press T to open Timer Settings over the hub,
    // change something, hit Apply — and `userAboutMe` changes, this effect
    // re-seeds, and the draft is gone with no warning.
    //
    // While the textarea has focus the draft belongs to the user; the incoming
    // value is left to be picked up on the next open/blur. `isAboutMeChanged`
    // then correctly shows unsaved edits so they can save or discard them.
    if (document.activeElement === aboutMeFieldRef.current) return;
    setDraftAboutMe(next);
  }, [userAboutMe]);

  const handleSaveAboutMe = () => {
    onUserAboutMeChange?.(draftAboutMe);
    setJustSaved(true);
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setJustSaved(false), 2000);
  };

  const isAboutMeChanged = draftAboutMe !== (userAboutMe ?? "");

  // The favourites filter wins over the profile switch. These used to be two
  // effects: the profile effect ran second (declaration order) and
  // unconditionally reset the tab to "featured", so switching profiles while
  // "Favs only" was on silently dropped the filter.
  useEffect(() => {
    setActiveTab((prev) => {
      if (favoritesOnly) return "favorites";
      return prev === "favorites" ? "featured" : prev;
    });
  }, [favoritesOnly]);

  useEffect(() => {
    if (!favoritesOnly) {
      setActiveTab((prev) => (prev === "favorites" ? "featured" : prev));
    }
    setGenreFilter("all");
    setExpandedPlaylistId(null);
  }, [activeProfileName, favoritesOnly]);

  const playlistGroups = useMemo((): PlaylistGroup[] => {
    const groupsMap = new Map<string, PlaylistGroup>();
    const groupTrackIdCache = new Map<string, Set<string>>();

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

        // Set-based dedupe: `group.tracks.some(...)` was O(n) per track, so
        // building one playlist group was quadratic in its size.
        const seenIds = groupTrackIdCache.get(group.id) ?? new Set<string>();
        groupTrackIdCache.set(group.id, seenIds);

        if (track.providerKind === "playlist" || track.providerKind === "album") {
          if (track.source === "spotify") {
            group.spotifyCollection = track;
            group.title = track.title;
            group.author = track.author;
            group.thumbnail = track.thumbnailDataUrl ?? track.thumbnail;
          }
          const resolved = resolvePlaylistTracks(track, tracks);
          for (const sub of resolved) {
            if (track.source === "spotify" && sub.id === track.id) continue;
            if (seenIds.has(sub.id)) continue;
            seenIds.add(sub.id);
            group.tracks.push(sub);
          }
        } else if (!seenIds.has(track.id)) {
          seenIds.add(track.id);
          group.tracks.push(track);
        }
      }
    }

    return Array.from(groupsMap.values());
  }, [tracks]);

  useEffect(() => {
    setExpandedTrackId(currentTrackId);
  }, [currentTrackId]);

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
    const baseTracks =
      activeTab === "favorites"
        ? tracks.filter((track) => favoriteSet.has(track.id))
        : tracks;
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
  }, [activeTab, categoryByTrack, favoriteSet, genreFilter, tracks]);

  // Mirror the rendered length for the (stable) drop handler. Written from an
  // effect, not during render: a render React may discard (StrictMode double
  // invoke, an interrupted transition, Suspense) would otherwise leave the ref
  // holding a length from an abandoned render, and `handleDrop`'s clamp would
  // then silently no-op the reorder.
  useEffect(() => {
    tracksRefLengthRef.current = visibleTracks.length;
  }, [visibleTracks.length]);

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

  const toggleExpanded = useCallback((id: string) => {
    // Was a plain assignment, so re-clicking an expanded card could never
    // collapse it — the details panel was stuck open.
    setExpandedTrackId((prev) => (prev === id ? null : id));
  }, []);

  /** Only the "featured" tab maps 1:1 onto the profile's track order. */
  const canReorder = activeTab === "featured" && !favoritesOnly;

  return (
    <>
      <LibraryDropzone
          busy={busy}
          onImport={onImport}
          onAddLink={onAddLink}
          onDropFiles={onDropFiles}
        />

        {/* A view switcher, NOT a tab widget.
            This used to be `role="tablist"` + `role="tab"`, but there is no
            `role="tabpanel"`, no `aria-controls`, no roving tabindex and no
            arrow-key handling anywhere — so assistive tech announced a tab
            widget whose tabs controlled nothing and had no keyboard contract.
            A group of toggle buttons states the same thing and is fully
            specified. (The `:focus-visible` outline is unaffected: it lives on
            `.library-tabs button`, not on the ARIA role.) */}
        <div
          className="library-tabs"
          role="group"
          aria-label="Music library views"
          onKeyDown={(event) => {
            // Arrow navigation is a tablist affordance, but it is useful here
            // too and costs nothing: six horizontally scrolling views.
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            const index = LIBRARY_TABS.findIndex(([id]) => id === activeTab);
            if (index < 0) return;
            const nextIndex =
              event.key === "ArrowRight"
                ? (index + 1) % LIBRARY_TABS.length
                : (index - 1 + LIBRARY_TABS.length) % LIBRARY_TABS.length;
            selectTab(LIBRARY_TABS[nextIndex][0]);
            const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
            buttons[nextIndex]?.focus();
          }}
        >
          {LIBRARY_TABS.map(([tab, label]) => (
            <button
              type="button"
              key={tab}
              aria-pressed={activeTab === tab}
              className={activeTab === tab ? "is-active" : undefined}
              onClick={() => selectTab(tab)}
            >
              {tab === "playlists" ? <Icon name="music-queue" size={13} /> : null}
              {tab === "favorites" ? <Icon name="heart" size={13} /> : null}
              {tab === "about" ? <Icon name="user" size={13} /> : null}
              {label}
            </button>
          ))}
        </div>

        {activeTab === "playlists" ? (
          <div className="library-playlists-section">
            <div className="library-toolbar">
              <h2 className="library-section-title">Playlisty</h2>
              <div className="library-toolbar-actions">
                <span className="library-toolbar-count">
                  {playlistGroups.length}{" "}
                  {playlistGroups.length === 1
                    ? "playlista"
                    : playlistGroups.length < 5
                      ? "playlisty"
                      : "playlist"}
                </span>
              </div>
            </div>

            {playlistGroups.length === 0 ? (
              <div className="library-empty library-empty--manager">
                <Icon name="music-queue" size={28} />
                <span>Brak playlist</span>
                <span style={{ fontSize: "0.82rem", opacity: 0.65, marginTop: "0.25rem", textAlign: "center", maxWidth: "22rem" }}>
                  Wklej powyżej link do playlisty z YouTube lub Spotify.
                </span>
              </div>
            ) : (
              <div className="library-playlists-list">
                {playlistGroups.map((group) => {
                  const isExpanded = expandedPlaylistId === group.id;
                  const firstTrack = group.spotifyCollection ?? group.tracks[0];
                  const count = group.tracks.length;
                  const countLabel = count === 1 ? "utwór" : count < 5 ? "utwory" : "utworów";
                  const subtitle = group.spotifyCollection
                    ? (group.spotifyCollection.providerKind === "album" ? "Album Spotify" : "Playlista Spotify")
                    : `${count} ${countLabel}`;

                  return (
                    <article
                      key={group.id}
                      className={`library-playlist-card ${isExpanded ? "is-expanded" : ""}`}
                    >
                      <div className="library-playlist-card-header">
                        <span
                          className="library-playlist-card-art"
                          aria-hidden="true"
                          style={
                            group.thumbnail
                              ? {
                                  backgroundImage: `linear-gradient(135deg, rgba(14, 25, 45, 0.18), rgba(17, 9, 28, 0.5)), ${cssUrl(group.thumbnail)}`,
                                }
                              : undefined
                          }
                        >
                          <Icon name="music-queue" size={22} />
                        </span>

                        <div className="library-playlist-card-meta">
                          <h3 className="library-playlist-card-title">{group.title}</h3>
                          <span className="library-playlist-card-subtitle">
                            {subtitle}
                            {group.author ? ` · ${group.author}` : ""}
                          </span>
                        </div>

                        <div className="library-playlist-card-actions">
                          {firstTrack && (
                            <KaTeXTooltip formula="\\text{Odtwórz playlistę}">
                              <button
                                type="button"
                                className="library-queue-play"
                                aria-label={`Odtwórz playlistę ${group.title}`}
                                onClick={() =>
                                  onPlayQueue(
                                    { kind: "playlist", playlistId: group.id },
                                    firstTrack.id,
                                  )
                                }
                              >
                                <Icon name="play" size={13} />
                              </button>
                            </KaTeXTooltip>
                          )}
                          {count > 0 && (
                            <button
                              type="button"
                              className="library-playlist-toggle-btn"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedPlaylistId((prev) =>
                                  prev === group.id ? null : group.id,
                                )
                              }
                            >
                              <span>{isExpanded ? "Zwiń" : "Pokaż utwory"}</span>
                              <Icon
                                name="chevron-down"
                                size={14}
                                style={{
                                  transform: isExpanded ? "rotate(180deg)" : "none",
                                  transition: "transform 180ms ease",
                                }}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="library-playlist-tracks-list" role="list">
                          {(() => {
                            const activePlayingTrack = tracks.find(
                              (item) => item.id === currentTrackId,
                            );
                            return group.tracks.map((t, idx) => {
                            const isCurrent =
                              t.id === currentTrackId ||
                              Boolean(
                                t.videoId &&
                                  activePlayingTrack?.videoId &&
                                  t.videoId === activePlayingTrack.videoId,
                              );
                            const isFav = favoriteSet.has(t.id);
                            const tArt = t.thumbnailDataUrl ?? t.thumbnail;

                            return (
                              <div
                                key={t.id}
                                className={`library-playlist-track-row ${isCurrent ? "is-current" : ""}`}
                                role="listitem"
                              >
                                <span className="playlist-track-index">
                                  {isCurrent ? (
                                    <Icon name="play" size={12} />
                                  ) : (
                                    idx + 1
                                  )}
                                </span>

                                <button
                                  type="button"
                                  className="library-playlist-track-info-btn"
                                  onClick={() =>
                                    onPlayQueue(
                                      { kind: "playlist", playlistId: group.id },
                                      t.id,
                                    )
                                  }
                                >
                                  <span
                                    className="playlist-track-thumb"
                                    aria-hidden="true"
                                    style={
                                      tArt
                                        ? {
                                            backgroundImage: cssUrl(tArt),
                                          }
                                        : undefined
                                    }
                                  >
                                    {!tArt && <Icon name="music" size={12} />}
                                  </span>
                                  <span className="playlist-track-texts">
                                    <strong className="playlist-track-title">
                                      {t.title}
                                    </strong>
                                    <span className="playlist-track-author">
                                      {t.author ?? "Audio"}
                                    </span>
                                  </span>
                                </button>

                                <div className="playlist-track-row-actions">
                                  <button
                                    type="button"
                                    className={`playlist-track-fav-btn ${isFav ? "is-favorite" : ""}`}
                                    aria-label={isFav ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
                                    onClick={() => onToggleFavorite(t.id)}
                                  >
                                    <Icon name="heart" size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="playlist-track-play-btn"
                                    aria-label={`Odtwórz ${t.title}`}
                                    onClick={() => onSelect(t.id)}
                                  >
                                    <Icon name="play" size={12} />
                                  </button>
                                </div>
                              </div>
                            );
                          });
                          })()}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === "about" ? (
          <div className="profile-about-me-section library-about-me-section">
            <GeminiApiKeySection />
            <div className="profile-about-me-header" style={{ marginTop: "1rem" }}>
              <span className="profile-about-me-title">Informacje o mnie</span>
              <span className="profile-about-me-subtitle">Pamięć AI</span>
            </div>
            <div className="profile-about-me-wrap">
              <textarea
                ref={aboutMeFieldRef}
                rows={6}
                maxLength={4000}
                placeholder="Opisz swój kontekst, rolę, preferencje lub nuanse (np. 'Jestem programistą, miewam spadek energii po południu, lubię małe kroki...')"
                value={draftAboutMe}
                aria-label="Informacje o mnie"
                onChange={(event) => setDraftAboutMe(event.target.value)}
              />
              <div className="profile-about-me-footer">
                <span className="profile-about-me-counter">
                  {draftAboutMe.length} / 4000
                </span>
                <button
                  type="button"
                  className={
                    justSaved
                      ? "profile-about-me-save-btn is-saved"
                      : "profile-about-me-save-btn"
                  }
                  disabled={!isAboutMeChanged && !justSaved}
                  onClick={handleSaveAboutMe}
                >
                  {justSaved ? (
                    <>
                      <Icon name="check" size={14} /> Zapisano
                    </>
                  ) : (
                    "Zapisz"
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {activeTab === "genres" ? (
              /* A toolbar of filter toggles, NOT a listbox. `KaTeXTooltip`
                 renders a generic `<span>` wrapper around its child, so every
                 `role="option"` was separated from the `role="listbox"` by an
                 untyped element — the listbox exposed ZERO items to assistive
                 tech, and a listbox also demands arrow-key navigation that was
                 never implemented. `aria-pressed` toggle buttons are accurate
                 and fully specified. */
              <div className="library-genre-filters" role="group" aria-label="Genres">
                <KaTeXTooltip formula="\text{All genres}">
                  <button
                    type="button"
                    aria-label="All genres"
                    aria-pressed={genreFilter === "all"}
                    className={genreFilter === "all" ? "is-active" : undefined}
                    onClick={() => setGenreFilter("all")}
                  >
                    Wszystkie
                  </button>
                </KaTeXTooltip>
                {genreOptions.map((category) => (
                  <KaTeXTooltip
                    key={category}
                    formula={`\\text{Genre:}~\\text{${escapeTex(formatCategory(category))}}`}
                  >
                    <button
                      type="button"
                      aria-label={`Filter genre ${formatCategory(category)}`}
                      aria-pressed={genreFilter === category}
                      className={genreFilter === category ? "is-active" : undefined}
                      onClick={() => setGenreFilter(category)}
                    >
                      {formatCategory(category)}
                    </button>
                  </KaTeXTooltip>
                ))}
                {hasUncategorizedTracks ? (
                  <KaTeXTooltip formula="\text{Tracks without a genre}">
                    <button
                      type="button"
                      aria-label="Tracks without a genre"
                      aria-pressed={genreFilter === "uncategorized"}
                      className={
                        genreFilter === "uncategorized" ? "is-active" : undefined
                      }
                      onClick={() => setGenreFilter("uncategorized")}
                    >
                      Bez kategorii
                    </button>
                  </KaTeXTooltip>
                ) : null}
              </div>
            ) : null}

            <div className="library-toolbar">
              <h2 className="library-section-title">
                {activeTab === "favorites"
                  ? "Moje Ulubione"
                  : activeTab === "genres" && genreFilter !== "all"
                    ? genreFilter === "uncategorized"
                      ? "Bez kategorii"
                      : formatCategory(genreFilter)
                    : activeTab === "genres"
                      ? "Gatunki"
                      : activeProfileName}
              </h2>
              <div className="library-toolbar-actions">
                <span className="library-toolbar-count">
                  {visibleTracks.length} items
                </span>
                <KaTeXTooltip formula={`\\text{${escapeTex(playQueueLabel)}}`}>
                  <button
                    type="button"
                    className="library-queue-play"
                    aria-label={playQueueLabel}
                    disabled={busy || visibleTracks.length === 0}
                    onClick={() =>
                      onPlayQueue(selectedQueue, visibleTracks[0]?.id ?? null)
                    }
                  >
                    <Icon name="play" size={13} />
                  </button>
                </KaTeXTooltip>
              </div>
            </div>

            {visibleTracks.length === 0 ? (
              <div className="library-empty library-empty--manager">
                <Icon name="music" size={28} />
                <span>
                  {activeTab === "favorites"
                    ? "No favorite tracks"
                    : "Your profile is empty"}
                </span>
              </div>
            ) : (
              <div className="library-grid">
                {visibleTracks.map((track, index) => {
                  const isBeingDragged = draggedTrackIndex === index;
                  const isDropTarget = dropTargetIndex === index;
                  const currentDropPos = isDropTarget ? dropPlacement : null;

                  return (
                    <TrackCard
                      key={track.id}
                      track={track}
                      index={index}
                      // Reordering is only wired up for the "featured" tab
                      // (see handleDragOver/handleDrop). Showing the drag
                      // cursor elsewhere looked broken: the card could be
                      // picked up and released with nothing happening.
                      draggable={canReorder}
                      isDragging={isBeingDragged}
                      dropPosition={currentDropPos}
                      onDragStart={handleDragStart}
                      onDragEnd={handleDragEnd}
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onMoveToProfile={onMoveTrackToProfile}
                      active={track.id === currentTrackId}
                      expanded={track.id === expandedTrackId}
                      favorite={favoriteSet.has(track.id)}
                      category={categoryByTrack.get(track.id) ?? null}
                      activeProfileName={activeProfileName}
                      busy={busy}
                      onSelect={onSelect}
                      onToggleExpanded={toggleExpanded}
                      onSelectGenre={selectGenre}
                      onToggleFavorite={onToggleFavorite}
                      onRemove={onRemove}
                      onViewPlaylist={handleViewPlaylist}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
    </>
  );
}, (previous, next) => {
  return (
    previous.tracks === next.tracks &&
    previous.activeProfileName === next.activeProfileName &&
    previous.currentTrackCategory === next.currentTrackCategory &&
    previous.currentTrackId === next.currentTrackId &&
    previous.favoriteTrackIds === next.favoriteTrackIds &&
    previous.favoritesOnly === next.favoritesOnly &&
    previous.busy === next.busy &&
    previous.userAboutMe === next.userAboutMe &&
    previous.onUserAboutMeChange === next.onUserAboutMeChange &&
    previous.onImport === next.onImport &&
    previous.onAddLink === next.onAddLink &&
    previous.onDropFiles === next.onDropFiles &&
    previous.onSelect === next.onSelect &&
    previous.onRemove === next.onRemove &&
    previous.onToggleFavorite === next.onToggleFavorite &&
    previous.onPlayQueue === next.onPlayQueue &&
    previous.onReorderTracks === next.onReorderTracks &&
    previous.onMoveTrackToProfile === next.onMoveTrackToProfile
  );
});

function escapeTex(value: string): string {
  return value.replace(/([\\{}$&#^_~%])/g, "\\$1");
}

function formatCategory(category: TrackCategory): string {
  return category.replace(/_/g, " ");
}
