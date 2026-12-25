import { useEffect, useMemo, useRef } from "react";
import { tracksLabel } from "../../lib/format";
import type { Track } from "../../types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { Thumbnail } from "../ui/Thumbnail";

export interface PlaylistTracksModalProps {
  open: boolean;
  onClose: () => void;
  playlistTitle?: string;
  tracks: Track[];
  currentTrackId: string | null;
  onSelectTrack: (trackId: string, autoplay?: boolean) => void;
  favoriteTrackIds?: string[];
  onToggleFavorite?: (trackId: string) => void;
}

export function PlaylistTracksModal({
  open,
  onClose,
  playlistTitle,
  tracks,
  currentTrackId,
  onSelectTrack,
  favoriteTrackIds = [],
  onToggleFavorite,
}: PlaylistTracksModalProps) {
  const currentRowRef = useRef<HTMLLIElement | null>(null);
  const favorites = useMemo(() => new Set(favoriteTrackIds), [favoriteTrackIds]);
  const currentVideoId = useMemo(
    () => tracks.find((track) => track.id === currentTrackId)?.videoId,
    [tracks, currentTrackId],
  );

  useEffect(() => {
    if (open) currentRowRef.current?.scrollIntoView?.({ block: "center" });
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="dialog"
      className="playlist-panel"
      label={playlistTitle || "Playlista"}
      title={
        <>
          <h2>{playlistTitle || "Playlista"}</h2>
          <span className="sheet-subtitle">{tracksLabel(tracks.length)}</span>
        </>
      }
      closeLabel="Zamknij listę utworów playlisty"
    >
      {tracks.length === 0 ? (
        <p className="empty-note">Ta playlista nie ma jeszcze wczytanych utworów.</p>
      ) : (
        <ul className="track-list sheet-body">
          {tracks.map((track, index) => {
            const isCurrent =
              track.id === currentTrackId ||
              Boolean(track.videoId && track.videoId === currentVideoId);
            const isFavorite = favorites.has(track.id);
            return (
              <li
                key={track.id}
                ref={isCurrent ? currentRowRef : undefined}
                className={isCurrent ? "track-row is-active" : "track-row"}
              >
                <button
                  type="button"
                  className="track-row-main"
                  aria-label={`Odtwórz ${track.title}`}
                  onClick={() => {
                    onSelectTrack(track.id, true);
                    onClose();
                  }}
                >
                  <span className="track-row-index">
                    {isCurrent ? (
                      <span title="Odtwarzane">
                        <Icon name="play" size={12} />
                      </span>
                    ) : (
                      index + 1
                    )}
                  </span>
                  <Thumbnail track={track} iconSize={15} />
                  <span className="track-row-copy">
                    <strong>{track.title}</strong>
                    {track.author ? <span>{track.author}</span> : null}
                  </span>
                </button>
                {onToggleFavorite ? (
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
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
