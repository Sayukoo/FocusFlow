import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { RemoteTrackInfo, Track } from "../../types";
import { Icon } from "../ui/Icon";
import { SoundCloudPlayer } from "./SoundCloudPlayer";
import { SpotifyPlayer } from "./SpotifyPlayer";
import { TikTokPlayer } from "./TikTokPlayer";
import { YouTubePlayer } from "./YouTubePlayer";

export interface RemotePlayerProps {
  track: Track | null;
  playing: boolean;
  volume: number;
  playbackRate?: number;
  seekRequest: { value: number; token: number } | null;
  onTime: (value: number) => void;
  onDuration: (value: number) => void;
  onPlaying: (playing: boolean) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onTrackChange?: (info: RemoteTrackInfo) => void;
}

/** Tracks browser/WebView connectivity so remote embeds can warn offline. */
function useIsOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return online;
}

/**
 * A provider's script cannot load without a connection, for example when the
 * app starts with Windows and is faster than the Wi-Fi. The player is then
 * built anew as soon as the connection is back or music is asked for again.
 */
function useSecondChance(
  online: boolean,
  playing: boolean,
  onError: (message: string) => void,
) {
  const [attempt, setAttempt] = useState(0);
  const failedRef = useRef(false);
  const latest = useRef({ playing, onError });
  latest.current = { playing, onError };

  const retry = useCallback(() => {
    if (!failedRef.current) return;
    failedRef.current = false;
    setAttempt((count) => count + 1);
  }, []);
  useEffect(() => {
    if (playing) retry();
  }, [playing, retry]);
  useEffect(() => {
    if (online) retry();
  }, [online, retry]);

  const onLoadError = useCallback((message: string) => {
    failedRef.current = true;
    // While nobody is waiting for music there is nothing to complain about.
    if (latest.current.playing) latest.current.onError(message);
  }, []);
  return { attempt, onLoadError };
}

export const RemotePlayer = memo(function RemotePlayer({
  track,
  ...props
}: RemotePlayerProps) {
  const online = useIsOnline();
  const { attempt, onLoadError } = useSecondChance(
    online,
    props.playing,
    props.onError,
  );
  const shared = { ...props, onLoadError };

  let player = null;
  if (track?.source === "youtube") {
    player = <YouTubePlayer key={attempt} track={track} {...shared} />;
  } else if (track?.source === "spotify") {
    player = <SpotifyPlayer key={attempt} track={track} {...shared} />;
  } else if (track?.source === "soundcloud") {
    player = <SoundCloudPlayer key={attempt} track={track} {...shared} />;
  } else if (track?.source === "tiktok") {
    player = <TikTokPlayer track={track} {...props} />;
  }

  return (
    <>
      {player}
      {track && !online ? (
        <div className="remote-offline-badge" role="status">
          <Icon name="link" size={13} />
          <span>Brak internetu</span>
        </div>
      ) : null}
    </>
  );
});
