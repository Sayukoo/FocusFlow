import { useEffect, useRef, useState, type MouseEvent } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getSpotifyTrackLink, isTauriRuntime } from "../../lib/audio";
import type { SpotifyEmbedController, SpotifyIframeApi } from "../../types";
import { Icon } from "../ui/Icon";
import type { RemotePlayerProps } from "./RemotePlayer";

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
  }
}

const SPOTIFY_ORIGIN = "https://open.spotify.com";
const API_URL = `${SPOTIFY_ORIGIN}/embed/iframe-api/v1`;
const START_IN_SPOTIFY = "Naciśnij odtwarzanie w panelu Spotify.";
let apiPromise: Promise<SpotifyIframeApi> | undefined;

export function SpotifyPlayer({ track, playing, onError, ...props }: RemotePlayerProps) {
  const link = getSpotifyTrackLink(track);
  const invalid = Boolean(track && !link);

  useEffect(() => {
    if (invalid) onError("Ten zapisany link Spotify jest nieprawidłowy. Dodaj aktualny link z aplikacji Spotify.");
  }, [invalid, onError]);

  if (!link) return null;
  return (
    <SpotifyEmbed
      key={link.url}
      url={link.url}
      uri={`spotify:${link.providerKind}:${link.providerId}`}
      isCollection={link.providerKind === "album" || link.providerKind === "playlist" || link.providerKind === "show"}
      playing={playing}
      onError={onError}
      {...props}
    />
  );
}

function SpotifyEmbed({
  url,
  uri,
  isCollection,
  playing,
  volume,
  seekRequest,
  onTime,
  onDuration,
  onPlaying,
  onEnded,
  onError,
}: Omit<RemotePlayerProps, "track"> & { url: string; uri: string; isCollection: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<SpotifyEmbedController | null>(null);
  const lastCommandRef = useRef<boolean | null>(null);
  const playbackRef = useRef({ playing: false, position: 0, duration: 0, ended: false });
  const lastSeekRef = useRef(seekRequest?.value === 0 ? seekRequest.token : undefined);
  const latest = useRef({ playing, onTime, onDuration, onPlaying, onEnded, onError });
  latest.current = { playing, onTime, onDuration, onPlaying, onEnded, onError };

  const [status, setStatus] = useState<"loading" | "ready" | "manual">("loading");
  const [needsClick, setNeedsClick] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Spotify replaces the target with its iframe. Keep React's host mounted.
    const target = host.appendChild(document.createElement("div"));
    const height = host.clientHeight || (isCollection ? 152 : 80);
    let active = true;

    const useManualPlayer = () => {
      if (!active) return;
      active = false;
      window.clearTimeout(timeout);
      controllerRef.current?.destroy();
      controllerRef.current = null;
      const iframe = document.createElement("iframe");
      iframe.title = "Odtwarzacz Spotify";
      iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      iframe.src = `${SPOTIFY_ORIGIN}/embed${new URL(url).pathname}`;
      host.replaceChildren(iframe);
      setStatus("manual");
    };

    const timeout = window.setTimeout(useManualPlayer, 12000);
    void loadSpotifyApi().then((api) => {
      if (!active) return;
      api.createController(target, { width: "100%", height, uri }, (controller) => {
        if (!active) {
          controller.destroy();
          return;
        }
        controllerRef.current = controller;
        const iframe = host.querySelector("iframe");
        if (iframe) {
          iframe.title = "Odtwarzacz Spotify";
          iframe.loading = "eager";
        }
        controller.addListener("ready", () => {
          if (!active) return;
          window.clearTimeout(timeout);
          setStatus("ready");
        });
        controller.addListener("playback_update", ({ data }) => {
          if (!active || !data) return;
          const previous = playbackRef.current;
          const duration = spotifySeconds(data.duration);
          const position = spotifySeconds(data.position);
          const callbacks = latest.current;
          if (duration > 0) {
            callbacks.onDuration(duration);
            callbacks.onTime(Math.min(position, duration));
          }
          if (typeof data.isPaused !== "boolean" || data.isBuffering) return;
          const playingNow = !data.isPaused;
          const atEnd = duration > 0 && position >= duration - 0.25;
          const resetAtEnd = position === 0 && previous.duration > 0 &&
            previous.position >= previous.duration - 1.25;
          const ended = !isCollection && !playingNow && previous.playing && (atEnd || resetAtEnd);
          playbackRef.current = { playing: playingNow, position, duration, ended: ended || (!playingNow && previous.ended) };
          // Ignore the initial paused update while the first play is pending.
          if (playingNow === previous.playing) return;
          lastCommandRef.current = playingNow;
          if (playingNow) setNeedsClick(false);
          callbacks.onPlaying(playingNow);
          if (ended) callbacks.onEnded();
        });
      });
    }).catch(useManualPlayer);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controllerRef.current?.destroy();
      controllerRef.current = null;
      host.replaceChildren();
    };
  }, [isCollection, uri, url]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (status === "manual" && playing) {
      latest.current.onPlaying(false);
    }
    if (status !== "ready" || !controller || lastCommandRef.current === playing) return;
    lastCommandRef.current = playing;
    if (!playing) {
      controller.pause();
      return;
    }
    controller.resume();
    const timeout = window.setTimeout(() => {
      if (playbackRef.current.playing) return;
      setNeedsClick(true);
      latest.current.onPlaying(false);
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [playing, status]);

  useEffect(() => {
    if (status !== "ready") return;
    hostRef.current?.querySelector("iframe")?.contentWindow?.postMessage(
      { command: "set_volume", value: Math.round(Math.min(1, Math.max(0, volume)) * 100) },
      SPOTIFY_ORIGIN,
    );
  }, [status, volume]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (status !== "ready" || !controller || !seekRequest || lastSeekRef.current === seekRequest.token) return;
    lastSeekRef.current = seekRequest.token;
    if (seekRequest.value === 0 && latest.current.playing && playbackRef.current.ended) {
      controller.restart();
    } else {
      controller.seek(seekRequest.value);
    }
  }, [seekRequest, status]);

  function handleOpenSpotify(event: MouseEvent<HTMLAnchorElement>) {
    if (isTauriRuntime()) {
      event.preventDefault();
      void openUrl(url).catch(() => latest.current.onError("Nie udało się otworzyć Spotify."));
    }
    controllerRef.current?.pause();
    const iframe = status === "manual" ? hostRef.current?.querySelector("iframe") : null;
    if (iframe) iframe.src = iframe.src;
    onPlaying(false);
  }

  return (
    <section
      aria-label="Spotify"
      className={`remote-player-host remote-player-host--spotify${isCollection ? " remote-player-host--spotify-playlist" : ""}`}
    >
      <div ref={hostRef} className="spotify-embed-frame" />
      {needsClick || status === "manual" ? <p role="status">{START_IN_SPOTIFY}</p> : null}
      <a href={url} target="_blank" rel="noreferrer" onClick={handleOpenSpotify}>
        <Icon name="share" size={14} />
        {isCollection ? "Otwórz całość w Spotify" : "Pełny utwór w Spotify"}
      </a>
    </section>
  );
}

function spotifySeconds(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value / 1000) : 0;
}

function loadSpotifyApi(): Promise<SpotifyIframeApi> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<SpotifyIframeApi>((resolve, reject) => {
    const script = document.createElement("script");
    const previousReady = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (api) => {
      resolve(api);
      previousReady?.(api);
    };
    script.src = API_URL;
    script.async = true;
    script.onerror = () => {
      window.onSpotifyIframeApiReady = previousReady;
      script.remove();
      apiPromise = undefined;
      reject(new Error("Could not load Spotify iframe API."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}
