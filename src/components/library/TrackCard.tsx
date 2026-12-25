import { memo, type DragEvent } from "react";
import type { TrackCategory } from "../../lib/gemini";
import type { Track } from "../../types";
import { Icon } from "../ui/Icon";
import { Thumbnail } from "../ui/Thumbnail";

interface TrackCardProps {
  track: Track;
  active: boolean;
  favorite: boolean;
  category: TrackCategory | null;
  activeProfileName: string;
  busy: boolean;
  onSelect: (trackId: string) => void;
  onSelectGenre: (category: TrackCategory) => void;
  onToggleFavorite: (trackId: string) => void;
  onRemove: (track: Track) => void;
  onViewPlaylist: (playlistId: string) => void;
  onMoveToProfile?: (trackId: string, targetProfileId: string) => void;
  // Drag & drop
  index: number;
  isDragging: boolean;
  dropPosition: "before" | "after" | null;
  onDragStart: (index: number) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>, index: number) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>, index: number) => void;
}

export const TrackCard = memo(function TrackCard({
  track,
  active,
  favorite,
  category,
  activeProfileName,
  busy,
  onSelect,
  onSelectGenre,
  onToggleFavorite,
  onRemove,
  onViewPlaylist,
  onMoveToProfile,
  index,
  isDragging,
  dropPosition,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: TrackCardProps) {
  const isEnergizing = /energiz|energetyczn/i.test(activeProfileName);
  const otherProfileId = isEnergizing ? "deep-work" : "energizing";
  const otherProfileName = isEnergizing ? "Chillowe" : "Energetyczne";
  const playlistId =
    track.playlistId ||
    (track.providerKind === "playlist" || track.providerKind === "album"
      ? track.providerId || track.id
      : undefined);

  return (
    <article
      className={[
        "track-row",
        active ? "is-active" : "",
        isDragging ? "is-dragging" : "",
        dropPosition ? `is-drop-${dropPosition}` : "",
      ]
        .filter(Boolean)
        .join(" ")}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("application/x-focusflow-track-id", track.id);
        event.dataTransfer.setData("text/plain", track.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(index);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => onDragOver(event, index)}
      onDragLeave={onDragLeave}
      onDrop={(event) => onDrop(event, index)}
    >
      <button
        type="button"
        className="track-row-main"
        aria-label={`Play ${track.title}`}
        aria-current={active ? "true" : undefined}
        onClick={() => onSelect(track.id)}
      >
        <Thumbnail track={track} />
        <span className="track-row-copy">
          <strong>{track.title}</strong>
          <span>{track.author ?? getSourceLabel(track)}</span>
        </span>
      </button>

      {category ? (
        <button
          type="button"
          className="track-genre"
          aria-label={`Filter genre ${formatCategory(category)}`}
          data-tip="Pokaż ten gatunek"
          onClick={() => onSelectGenre(category)}
        >
          {formatCategory(category)}
        </button>
      ) : null}

      <div className="track-row-actions">
        {playlistId ? (
          <button
            type="button"
            className="icon-btn icon-btn--small"
            aria-label={`Pokaż playlistę z utworem ${track.title}`}
            data-tip={track.playlistTitle || "Pokaż playlistę"}
            onClick={() => onViewPlaylist(playlistId)}
          >
            <Icon name="music-queue" size={16} />
          </button>
        ) : null}
        {onMoveToProfile ? (
          <button
            type="button"
            className="icon-btn icon-btn--small"
            aria-label={`Przenieś ${track.title} do ${otherProfileName}`}
            data-tip={`Przenieś do: ${otherProfileName}`}
            disabled={busy}
            onClick={() => onMoveToProfile(track.id, otherProfileId)}
          >
            <Icon name="swap" size={16} />
          </button>
        ) : null}
        <button
          type="button"
          className="icon-btn icon-btn--small"
          aria-label={`Delete ${track.title} from ${activeProfileName}`}
          data-tip="Usuń z profilu"
          disabled={busy}
          onClick={() => onRemove(track)}
        >
          <Icon name="trash" size={16} />
        </button>
      </div>

      <button
        type="button"
        className={
          favorite
            ? "icon-btn icon-btn--small like-btn is-favorite"
            : "icon-btn icon-btn--small like-btn"
        }
        aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
        aria-pressed={favorite}
        data-tip={favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
        onClick={() => onToggleFavorite(track.id)}
      >
        <Icon name={favorite ? "heart-filled" : "heart"} size={16} />
      </button>
    </article>
  );
});

export function formatCategory(category: TrackCategory): string {
  return category.replace(/_/g, " ").toLowerCase();
}

function getSourceLabel(track: Track): string {
  if (track.source === "youtube") return "YouTube";
  if (track.source === "spotify") return "Spotify";
  if (track.source === "soundcloud") return "SoundCloud";
  if (track.source === "tiktok") return "TikTok";
  return `Plik ${(track.extension || "audio").toUpperCase()}`;
}
