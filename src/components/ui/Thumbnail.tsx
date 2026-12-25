import { memo, useEffect, useState } from "react";
import type { Track } from "../../types";
import { Icon } from "./Icon";

interface ThumbnailProps {
  track: Pick<Track, "thumbnail" | "thumbnailDataUrl">;
  iconSize?: number;
}

/**
 * PERF: YouTube covers are requested as the 320 × 180 variant; the full-size
 * one weighs several times more and is never shown larger than a small tile.
 */
export function smallThumbnailUrl(url: string): string {
  return url.replace(
    /(i\.ytimg\.com\/vi\/[^/]+\/)(?:maxresdefault|sddefault|hqdefault)\.jpg/,
    "$1mqdefault.jpg",
  );
}

export const Thumbnail = memo(function Thumbnail({
  track,
  iconSize = 20,
}: ThumbnailProps) {
  const source = track.thumbnailDataUrl ?? track.thumbnail;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [source]);

  return (
    <span className="thumb" aria-hidden="true">
      {source && !failed ? (
        <img
          src={smallThumbnailUrl(source)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <Icon name="music" size={iconSize} />
      )}
    </span>
  );
});
