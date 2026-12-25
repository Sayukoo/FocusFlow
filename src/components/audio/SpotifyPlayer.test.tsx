import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Track } from "../../types";
import { RemotePlayer } from "./RemotePlayer";

const track: Track = {
  id: "spotify:track:abc",
  title: "Test",
  filename: "Test",
  path: "https://open.spotify.com/track/abc",
  url: "https://open.spotify.com/track/abc",
  extension: "spotify",
  source: "spotify",
  providerId: "abc",
  providerKind: "track",
};

const props = {
  playing: false,
  volume: 0.5,
  seekRequest: null,
  onTime: vi.fn(),
  onDuration: vi.fn(),
  onPlaying: vi.fn(),
  onEnded: vi.fn(),
  onError: vi.fn(),
};

it("survives leaving a Spotify track after the API swapped in its iframe", async () => {
  // Like the real API: the element it is given disappears from the document.
  const createController = vi.fn(
    (element: HTMLElement, _options: unknown, ready: (controller: never) => void) => {
      element.replaceWith(document.createElement("iframe"));
      ready({ addListener: vi.fn(), play: vi.fn(), pause: vi.fn(), seek: vi.fn() } as never);
    },
  );

  const { container, rerender } = render(<RemotePlayer track={track} {...props} />);
  await act(async () => {
    window.onSpotifyIframeApiReady?.({ createController });
  });

  expect(createController).toHaveBeenCalledOnce();
  expect(container.querySelectorAll(".remote-player-host iframe")).toHaveLength(1);
  expect(() => rerender(<RemotePlayer track={null} {...props} />)).not.toThrow();
  expect(container.querySelector("iframe")).toBeNull();
});
