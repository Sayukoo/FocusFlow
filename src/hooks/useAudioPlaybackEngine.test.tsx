import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { useAudioPlaybackEngine } from "./useAudioPlaybackEngine";

vi.mock("@tauri-apps/api/core", () => ({ convertFileSrc: (p: string) => p }));

function renderPlaybackEngine(duckingMultiplier = 1) {
  const initialProps = { ducking: duckingMultiplier };
  const utils = renderHook(
    ({ ducking }: { ducking: number }) => {
      const startSessionRef = useRef<() => void>(() => {});
      const audioElementRef = useRef<HTMLAudioElement | null>(null);
      const volumeRef = useRef(1);
      return useAudioPlaybackEngine({
        runningInTauri: false,
        startSessionRef,
        duckingMultiplier: ducking,
        audioElementRef,
        volumeRef,
      });
    },
    { initialProps },
  );
  return {
    ...utils,
    /** Re-render with the SAME props (a plain parent re-render). */
    rerenderSame: () => utils.rerender(initialProps),
  };
}

/**
 * `loadTrack` used to list `startSession` as a dependency. `startSession` was
 * unstable (see useTimerEngine.test.tsx), so `loadTrack` got a new identity on
 * every render — which invalidated `selectTrack` / `playNext` / `playPrevious`
 * / `togglePlay` in `useAudioLibrary` and every memo() beneath them.
 *
 * `startSessionRef` is now read through a ref, so `loadTrack` is stable for the
 * lifetime of the hook regardless of what the timer engine does.
 */
describe("useAudioPlaybackEngine identity stability", () => {
  it("keeps loadTrack stable across re-renders", () => {
    const { result, rerenderSame } = renderPlaybackEngine();

    const firstLoadTrack = result.current.loadTrack;

    rerenderSame();
    expect(result.current.loadTrack).toBe(firstLoadTrack);

    rerenderSame();
    expect(result.current.loadTrack).toBe(firstLoadTrack);
  });

  it("keeps loadTrack stable when the ducking multiplier changes", () => {
    const { result, rerender } = renderPlaybackEngine();

    const firstLoadTrack = result.current.loadTrack;
    rerender({ ducking: 0.2 });

    expect(result.current.loadTrack).toBe(firstLoadTrack);
  });

  it("keeps the transport callbacks stable across re-renders", () => {
    const { result, rerenderSame } = renderPlaybackEngine();

    const identities = {
      loadTrack: result.current.loadTrack,
      seek: result.current.seek,
      setVolume: result.current.setVolume,
      setPlaybackRate: result.current.setPlaybackRate,
      setPlayingState: result.current.setPlayingState,
      stopAllPlayback: result.current.stopAllPlayback,
      resetPlaybackSlots: result.current.resetPlaybackSlots,
      onRemotePlaying: result.current.onRemotePlaying,
      onRemoteError: result.current.onRemoteError,
      onRemoteTime: result.current.onRemoteTime,
      onRemoteDuration: result.current.onRemoteDuration,
    };

    rerenderSame();

    for (const [name, fn] of Object.entries(identities)) {
      expect(result.current[name as keyof typeof identities], name).toBe(fn);
    }
  });

  it("starts a focus session through the ref when a track autoplays", async () => {
    const startSession = vi.fn();
    const { result } = renderHook(() => {
      const startSessionRef = useRef<() => void>(startSession);
      const audioElementRef = useRef<HTMLAudioElement | null>(null);
      const volumeRef = useRef(1);
      return useAudioPlaybackEngine({
        runningInTauri: false,
        startSessionRef,
        duckingMultiplier: 1,
        audioElementRef,
        volumeRef,
      });
    });

    // Playback engines rely on `play()` rejecting for unsupported codecs in
    // jsdom, so stub the happy path explicitly.
    const audioSpy = vi
      .spyOn(window.HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);

    await act(async () => {
      await result.current.loadTrack(
        {
          id: "t1",
          title: "Track",
          filename: "track.mp3",
          path: "/tmp/track.mp3",
          extension: "mp3",
          source: "browser",
        },
        true,
      );
    });

    expect(startSession).toHaveBeenCalledTimes(1);
    audioSpy.mockRestore();
  });

  it("emits a seek-to-0 request when loading a remote track", async () => {
    const { result } = renderHook(() => {
      const startSessionRef = useRef<() => void>(() => {});
      const audioElementRef = useRef<HTMLAudioElement | null>(null);
      const volumeRef = useRef(1);
      return useAudioPlaybackEngine({
        runningInTauri: false,
        startSessionRef,
        duckingMultiplier: 1,
        audioElementRef,
        volumeRef,
      });
    });

    await act(async () => {
      await result.current.loadTrack(
        {
          id: "yt-1",
          title: "YouTube Beat",
          filename: "beat",
          path: "",
          extension: "",
          source: "youtube",
          videoId: "dQw4w9WgXcQ",
        },
        true,
      );
    });

    expect(result.current.remoteSeekRequest).toEqual(
      expect.objectContaining({ value: 0 }),
    );
  });
});
