import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { useTimerEngine } from "./useTimerEngine";

const announcePhaseTransition = vi.fn(async () => undefined);
const startAppLock = vi.fn(async () => undefined);
const stopAppLock = vi.fn(async () => undefined);

vi.mock("../lib/phaseCues", () => ({
  announcePhaseTransition: (...args: unknown[]) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (announcePhaseTransition as any)(...args),
}));
vi.mock("../lib/appLock", () => ({
  startAppLock: () => startAppLock(),
  stopAppLock: () => stopAppLock(),
}));

function renderTimerEngine() {
  return renderHook(() => {
    const audioElementRef = useRef<HTMLAudioElement | null>(null);
    const volumeRef = useRef(1);
    return useTimerEngine({ audioElementRef, volumeRef });
  });
}

/**
 * Regression cover for an identity cascade that silently disabled every
 * `memo()` in the app.
 *
 * `useAudioLibrary` used to hand this hook INLINE getters
 * (`getAudioElement: () => engine.audioRef.current`). Those are new function
 * objects on every render, so `announceTimerCue` — whose `useCallback` lists
 * them as deps — got a new identity every render. That cascaded:
 *
 *   announceTimerCue -> startSession -> loadTrack -> selectTrack / playNext /
 *   togglePlay -> every handler in App.tsx -> every `memo()` in the tree
 *
 * and it also made `useAudioLibrary`'s 500 ms timer `setInterval` tear itself
 * down and synchronously re-run `tick()` on EVERY commit.
 *
 * The fix passes the refs themselves. These tests pin that invariant.
 */
describe("useTimerEngine identity stability", () => {
  it("keeps announceTimerCue and startSession stable across re-renders", () => {
    const { result, rerender } = renderTimerEngine();

    const firstAnnounce = result.current.announceTimerCue;
    const firstStart = result.current.startSession;
    const firstSetSessionActive = result.current.setSessionActive;

    rerender();

    expect(result.current.announceTimerCue).toBe(firstAnnounce);
    expect(result.current.startSession).toBe(firstStart);
    expect(result.current.setSessionActive).toBe(firstSetSessionActive);
  });

  it("points startSessionRef at the current startSession", () => {
    const { result } = renderTimerEngine();

    expect(result.current.startSessionRef.current).toBe(
      result.current.startSession,
    );
  });

  it("does not announce initial voice cues when a session starts", () => {
    announcePhaseTransition.mockClear();
    const { result } = renderTimerEngine();

    act(() => {
      result.current.startSession();
      result.current.startSession();
    });

    expect(announcePhaseTransition).not.toHaveBeenCalled();
  });
});
