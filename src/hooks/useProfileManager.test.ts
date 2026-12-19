import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { ProfileStore } from "../lib/profiles";
import { loadProfileStore, moveTrackToProfile } from "../lib/profiles";
import { useProfileManager } from "./useProfileManager";

describe("useProfileManager", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists a store that differs only in userProfileOverrides", () => {
    // Regression: the equality guard did not compare `userProfileOverrides`, so
    // moving a track into the profile it is already in changed ONLY the
    // override — the guard reported "equal", early-returned, and the manual
    // assignment was silently dropped (never written to storage).
    const { result } = renderHook(() => useProfileManager());
    const base = loadProfileStore();

    const withTrack = {
      ...base,
      trackIdsByProfile: { ...base.trackIdsByProfile, "deep-work": ["track-1"] },
    };
    act(() => {
      result.current.commitProfileStore(withTrack as ProfileStore);
    });
    expect(result.current.profileStoreRef.current.trackIdsByProfile["deep-work"]).toEqual([
      "track-1",
    ]);

    // Same memberships, but a manual override that points at Energizing.
    const overridden: ProfileStore = {
      ...result.current.profileStoreRef.current,
      userProfileOverrides: { "track-1": "energizing" },
    };
    act(() => {
      result.current.commitProfileStore(overridden);
    });

    expect(result.current.profileStoreRef.current.userProfileOverrides).toEqual({
      "track-1": "energizing",
    });
    // And it must have reached storage, not just memory.
    expect(
      loadProfileStore().userProfileOverrides?.["track-1"],
    ).toBe("energizing");
  });

  it("keeps memberships and a manual override consistent", () => {
    const { result } = renderHook(() => useProfileManager());
    const base = loadProfileStore();
    const withTrack: ProfileStore = {
      ...base,
      trackIdsByProfile: { ...base.trackIdsByProfile, "deep-work": ["track-1"] },
    };
    act(() => {
      result.current.commitProfileStore(withTrack);
    });

    const moved = moveTrackToProfile(
      result.current.profileStoreRef.current,
      "track-1",
      "energizing",
    );
    act(() => {
      result.current.commitProfileStore(moved);
    });

    expect(result.current.profileStoreRef.current.userProfileOverrides).toEqual({
      "track-1": "energizing",
    });
  });
});
