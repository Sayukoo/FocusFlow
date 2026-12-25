import { memo, useState } from "react";
import type { TrackCategory, TrackCategoryStatus } from "../../lib/gemini";
import type { Track } from "../../types";
import { Icon } from "../ui/Icon";
import { Thumbnail } from "../ui/Thumbnail";

interface TrackMetaDisplayProps {
  currentTrack: Track | null;
  isFavorite: boolean;
  categoryStatus: TrackCategoryStatus;
  currentCategory: TrackCategory | null;
  hasPlaylist?: boolean;
  playlistTrackCount?: number;
  onOpenPlaylistModal?: () => void;
  onOpenHub: () => void;
  /** Where the Gemini key is entered. */
  onOpenAiSetup: () => void;
  onToggleFavorite: (trackId: string) => void;
  onRequestCategory: (track: Track) => void;
}

function sourceName(track: Track): string {
  switch (track.source) {
    case "youtube":
      return "YouTube";
    case "spotify":
      return "Spotify";
    case "soundcloud":
      return "SoundCloud";
    case "tiktok":
      return "TikTok";
    default:
      return `Plik ${(track.extension || "audio").toUpperCase()}`;
  }
}

function describeCategoryAction(status: TrackCategoryStatus): {
  label: string;
  tip: string;
  needsSetup?: boolean;
} {
  switch (status) {
    case "categorizing":
      return { label: "Classifying track", tip: "Rozpoznaję gatunek…" };
    case "missing-configuration":
    case "no-api-key":
      return {
        label: "Set up Gemini to categorize this track",
        tip: "Dodaj klucz Gemini, a AI rozpozna gatunek",
        needsSetup: true,
      };
    case "invalid-api-key":
      return {
        label: "Fix the Gemini API key",
        tip: "Klucz Gemini jest nieprawidłowy",
        needsSetup: true,
      };
    case "request-failed":
    case "rate-limited":
      return {
        label: "Retry AI category",
        tip:
          status === "rate-limited"
            ? "Limit zapytań Gemini — spróbuj ponownie"
            : "Nie udało się rozpoznać gatunku — ponów",
      };
    default:
      return { label: "Categorize track with Gemini AI", tip: "Rozpoznaj gatunek (AI)" };
  }
}

export const TrackMetaDisplay = memo(function TrackMetaDisplay({
  currentTrack,
  isFavorite,
  categoryStatus,
  currentCategory,
  hasPlaylist = false,
  playlistTrackCount = 0,
  onOpenPlaylistModal,
  onOpenHub,
  onOpenAiSetup,
  onToggleFavorite,
  onRequestCategory,
}: TrackMetaDisplayProps) {
  // Bumped on every "like" so the pulse replays; 0 means no animation.
  const [likeCount, setLikeCount] = useState(0);
  const loading = categoryStatus === "categorizing";
  const action = describeCategoryAction(categoryStatus);

  if (!currentTrack) {
    return (
      <div className="now-playing">
        <button type="button" className="now-empty" onClick={onOpenHub}>
          <Icon name="music" size={18} />
          Dodaj muzykę
        </button>
      </div>
    );
  }

  return (
    <div className="now-playing">
      <button
        type="button"
        className="cover"
        aria-label={currentTrack.title}
        data-tip="Biblioteka"
        data-tip-key="L"
        onClick={onOpenHub}
      >
        <Thumbnail track={currentTrack} />
      </button>

      <div className="now-meta">
        <button type="button" className="now-title" onClick={onOpenHub}>
          {currentTrack.title}
        </button>
        <div className="now-sub">
          <span className="now-source">{sourceName(currentTrack)}</span>
          {currentCategory ? (
            <span className="now-category">{currentCategory.toUpperCase()}</span>
          ) : (
            <button
              type="button"
              className={loading ? "now-ai is-loading" : "now-ai"}
              aria-label={action.label}
              aria-busy={loading}
              data-tip={action.tip}
              disabled={loading}
              onClick={() =>
                action.needsSetup
                  ? onOpenAiSetup()
                  : onRequestCategory(currentTrack)
              }
            >
              <Icon name="sparkles" size={13} />
            </button>
          )}
          {hasPlaylist && onOpenPlaylistModal ? (
            <button
              type="button"
              className="now-playlist"
              aria-label="Pokaż utwory w tej playliście"
              data-tip="Utwory z tej playlisty"
              onClick={onOpenPlaylistModal}
            >
              <Icon name="music-queue" size={14} />
              {playlistTrackCount > 1 ? playlistTrackCount : "Playlista"}
            </button>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        className={isFavorite ? "icon-btn like-btn is-favorite" : "icon-btn like-btn"}
        aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
        aria-pressed={isFavorite}
        data-tip={isFavorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
        onClick={() => {
          if (!isFavorite) setLikeCount((count) => count + 1);
          onToggleFavorite(currentTrack.id);
        }}
      >
        <Icon
          key={likeCount}
          name={isFavorite ? "heart-filled" : "heart"}
          className={likeCount > 0 && isFavorite ? "is-pulsing" : ""}
        />
      </button>
    </div>
  );
});
