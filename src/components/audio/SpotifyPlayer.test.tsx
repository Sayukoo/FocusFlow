import { act, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { expect, it, vi } from "vitest";
import type { SpotifyEmbedController, SpotifyPlaybackEvent, Track } from "../../types";
import { SpotifyPlayer } from "./SpotifyPlayer";

const makeTrack = (kind: string, id: string): Track => ({
  id: `spotify:${id}`,
  title: "Spotify test",
  filename: "Spotify test",
  extension: "spotify",
  path: `https://open.spotify.com/intl-pl/${kind}/${id}`,
  source: "spotify",
  providerKind: kind,
  providerId: id,
});

it("keeps the Spotify embed mounted until switching content and waits for readiness", async () => {
  const firstId = "4uLU6hMCjMI75M1A2tKUQC";
  const albumId = "4aawyAB9vmqN3uQ7FjRGTy";
  const firstTrack = makeTrack("track", firstId);
  const album = makeTrack("album", albumId);
  const props = {
    playing: true,
    volume: 1,
    seekRequest: null,
    onPlaying: vi.fn(),
    onTime: vi.fn(),
    onDuration: vi.fn(),
    onEnded: vi.fn(),
    onError: vi.fn(),
    onTrackChange: vi.fn(),
  };
  const controllers: Array<{
    controller: SpotifyEmbedController;
    emit: (event: "ready" | "playback_update", detail?: SpotifyPlaybackEvent) => void;
  }> = [];
  const createController = vi.fn((
    target: HTMLElement,
    _options: unknown,
    callback: (controller: SpotifyEmbedController) => void,
  ) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("allow", "encrypted-media; autoplay");
    target.replaceWith(iframe);
    const events = new Map<string, (event: SpotifyPlaybackEvent) => void>();
    const controller = {
      addListener: events.set.bind(events),
      destroy: vi.fn(() => iframe.remove()),
      pause: vi.fn(),
      resume: vi.fn(),
      restart: vi.fn(),
      seek: vi.fn(),
    };
    controllers.push({ controller, emit: (name, event = {}) => events.get(name)?.(event) });
    callback(controller);
  });

  const view = render(<StrictMode><SpotifyPlayer {...props} track={firstTrack} /></StrictMode>);
  await act(async () => window.onSpotifyIframeApiReady?.({ createController }));
  const first = controllers[0];
  expect(controllers).toHaveLength(1);
  expect(createController.mock.calls[0][1]).toMatchObject({ uri: `spotify:track:${firstId}` });
  expect(first.controller.resume).not.toHaveBeenCalled();
  act(() => first.emit("playback_update", { data: { isPaused: true, position: 0, duration: 200000 } }));
  expect(props.onPlaying).not.toHaveBeenCalled();
  act(() => first.emit("ready"));
  expect(first.controller.resume).toHaveBeenCalledOnce();
  expect(screen.getByTitle("Odtwarzacz Spotify")).toHaveAttribute("allow", expect.stringContaining("encrypted-media"));
  expect(screen.getByRole("link", { name: "Pełny utwór w Spotify" })).toHaveAttribute("href", `https://open.spotify.com/track/${firstId}`);

  act(() => first.emit("playback_update", { data: { isPaused: false, position: 42000, duration: 200000 } }));
  expect(props.onPlaying).toHaveBeenLastCalledWith(true);
  expect(props.onTime).toHaveBeenLastCalledWith(42);
  act(() => first.emit("playback_update", { data: { isPaused: true, position: 200000, duration: 200000 } }));
  expect(props.onEnded).toHaveBeenCalledOnce();
  view.rerender(<StrictMode><SpotifyPlayer {...props} track={album} /></StrictMode>);
  await act(async () => {});
  expect(first.controller.destroy).toHaveBeenCalledOnce();
  expect(view.container.querySelectorAll("iframe")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Otwórz całość w Spotify" })).toHaveAttribute("href", `https://open.spotify.com/album/${albumId}`);

  act(() => first.emit("playback_update", { data: { isPaused: false, position: 2000, duration: 5000 } }));
  expect(props.onTime).toHaveBeenLastCalledWith(200);
  view.unmount();
  expect(controllers[1].controller.destroy).toHaveBeenCalledOnce();
});
