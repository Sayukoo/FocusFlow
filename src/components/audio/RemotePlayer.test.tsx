import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "../../types";
import { RemotePlayer } from "./RemotePlayer";

const track = (source: "youtube" | "spotify" | "soundcloud"): Track => ({
  id: `${source}:1`,
  title: "Test",
  filename: "Test",
  path: `https://example.com/${source}`,
  url: `https://example.com/${source}`,
  extension: source,
  source,
  videoId: source === "youtube" ? "abcdefghijk" : undefined,
});

const scripts = () => [...document.head.querySelectorAll("script")];

/** What the browser does when there is no connection. */
const failToLoad = () =>
  act(async () => {
    for (const script of scripts()) script.onerror?.(new Event("error"));
  });

describe.each(["youtube", "spotify", "soundcloud"] as const)(
  "RemotePlayer without a connection (%s)",
  (source) => {
    beforeEach(() => scripts().forEach((script) => script.remove()));

    it("stays quiet until music is asked for, then tries again", async () => {
      const props = {
        track: track(source),
        volume: 0.5,
        seekRequest: null,
        onTime: vi.fn(),
        onDuration: vi.fn(),
        onPlaying: vi.fn(),
        onEnded: vi.fn(),
        onError: vi.fn(),
      };
      const { rerender } = render(<RemotePlayer {...props} playing={false} />);
      expect(scripts()).toHaveLength(1);
      await failToLoad();
      expect(props.onError).not.toHaveBeenCalled();
      expect(scripts()).toHaveLength(0);

      rerender(<RemotePlayer {...props} playing />);
      expect(scripts()).toHaveLength(1);
      await failToLoad();
      expect(props.onError).toHaveBeenCalledOnce();

      // The connection came back on its own.
      rerender(<RemotePlayer {...props} playing={false} />);
      await act(async () => {
        window.dispatchEvent(new Event("offline"));
      });
      await act(async () => {
        window.dispatchEvent(new Event("online"));
      });
      expect(scripts()).toHaveLength(1);
      expect(props.onError).toHaveBeenCalledOnce();
    });
  },
);
