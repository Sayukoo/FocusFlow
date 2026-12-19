import { beforeEach, describe, expect, it } from "vitest";
import {
  addCustomProfile,
  assignTracksToProfile,
  createDefaultProfileStore,
  deleteCustomProfile,
  getProfileFavoriteIds,
  getProfileTrackIds,
  isTrackSharedWithAnotherProfile,
  loadProfileStore,
  moveTrackToProfile,
  moveProfileTrackById,
  reconcileProfileTracks,
  removeTracksFromProfile,
  removeTracksFromProfiles,
  reorderProfileTracks,
  saveProfileStore,
  setActiveProfile,
  toggleProfileFavorite,
} from "./profiles";
import type { Track } from "../types";

describe("profile storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts with Deep Work active and Energizing available", () => {
    const store = createDefaultProfileStore();

    expect(store.activeProfileId).toBe("deep-work");
    expect(store.profiles.map((profile) => profile.name)).toEqual([
      "Deep Work",
      "Energizing",
    ]);
  });

  it("migrates legacy tracks and favorites into Deep Work once", () => {
    localStorage.setItem(
      "focusflow.favorites",
      JSON.stringify(["track-1", "track-1", "missing"]),
    );

    const migrated = reconcileProfileTracks(
      createDefaultProfileStore(),
      ["track-1", "track-2"],
    );

    expect(migrated.migrationComplete).toBe(true);
    expect(getProfileTrackIds(migrated, "deep-work")).toEqual([
      "track-1",
      "track-2",
    ]);
    expect(getProfileFavoriteIds(migrated, "deep-work")).toEqual([
      "track-1",
      "missing",
    ]);
  });

  it("persists normalized profile state", () => {
    const first = addCustomProfile(createDefaultProfileStore(), "Exam sprint");
    expect(first.profile).not.toBeNull();
    saveProfileStore(first.store);

    const restored = loadProfileStore();
    expect(restored.profiles[restored.profiles.length - 1]?.name).toBe(
      "Exam sprint",
    );
    expect(restored.activeProfileId).toBe("deep-work");
  });

  it("keeps membership and favorites scoped to a profile", () => {
    const custom = addCustomProfile(
      createDefaultProfileStore(),
      "Writing",
    ).store;
    const writing = custom.profiles.find((profile) => profile.name === "Writing");
    expect(writing).toBeDefined();

    const withTracks = assignTracksToProfile(custom, writing!.id, ["track-1"]);
    const withFavorite = toggleProfileFavorite(withTracks, writing!.id, "track-1");
    const deepWork = setActiveProfile(withFavorite, "deep-work");

    expect(getProfileTrackIds(withFavorite, writing!.id)).toEqual(["track-1"]);
    expect(getProfileFavoriteIds(withFavorite, writing!.id)).toEqual(["track-1"]);
    expect(getProfileTrackIds(deepWork)).toEqual([]);
    expect(getProfileFavoriteIds(deepWork)).toEqual([]);
  });

  it("forgets a removed track's profile override", () => {
    // Regression: overrides have absolute precedence on the next reconcile,
    // so a surviving entry silently dragged a re-added track back to the
    // profile it had been deleted from.
    const custom = addCustomProfile(createDefaultProfileStore(), "Writing").store;
    const writing = custom.profiles.find((profile) => profile.name === "Writing")!;
    const moved = moveTrackToProfile(custom, "track-1", writing.id);
    expect(moved.userProfileOverrides?.["track-1"]).toBe(writing.id);

    const removed = removeTracksFromProfiles(moved, ["track-1"]);
    expect(removed.userProfileOverrides?.["track-1"]).toBeUndefined();
  });

  it("drops ids for tracks that no longer exist during reconcile", () => {
    // Otherwise the stored id list only ever grew, so its length drifted away
    // from the visible track list.
    const store = assignTracksToProfile(
      createDefaultProfileStore(),
      "deep-work",
      ["track-1"],
    );
    const reconciled = reconcileProfileTracks(store, ["track-2"]);
    expect(getProfileTrackIds(reconciled, "deep-work")).toEqual(["track-2"]);
  });

  it("clears overrides when removing from a single profile", () => {
    // Regression: `removeTracksFromProfiles` cleared `userProfileOverrides` but
    // `removeTracksFromProfile` did not. A surviving override wins on the next
    // reconcile, which re-added the track to the overridden profile AND pulled
    // it out of every other one — so "remove from this profile" silently
    // reverted for a track that lived in two profiles.
    const custom = addCustomProfile(
      createDefaultProfileStore(),
      "Writing",
    ).store;
    const writing = custom.profiles.find((profile) => profile.name === "Writing")!;
    const moved = moveTrackToProfile(custom, "track-1", writing.id);
    const shared = assignTracksToProfile(moved, "deep-work", ["track-1"]);

    const removed = removeTracksFromProfile(shared, writing.id, ["track-1"]);
    expect(removed.userProfileOverrides?.["track-1"]).toBeUndefined();

    // And it must STAY removed across a reconcile.
    const reconciled = reconcileProfileTracks(removed, ["track-1"]);
    expect(getProfileTrackIds(reconciled, writing.id)).not.toContain("track-1");
    expect(getProfileTrackIds(reconciled, "deep-work")).toContain("track-1");
  });

  it("keeps a shared track in its other profile when removed from one", () => {
    const custom = addCustomProfile(
      createDefaultProfileStore(),
      "Writing",
    ).store;
    const writing = custom.profiles.find((profile) => profile.name === "Writing")!;
    const shared = assignTracksToProfile(
      assignTracksToProfile(custom, "deep-work", ["track-1", "track-2"]),
      writing!.id,
      ["track-1"],
    );

    const removed = removeTracksFromProfile(shared, writing.id, ["track-1"]);
    expect(getProfileTrackIds(removed, writing.id)).toEqual([]);
    expect(getProfileTrackIds(removed, "deep-work")).toEqual([
      "track-1",
      "track-2",
    ]);
  });

  it("reconcile is idempotent and preserves manual ordering", () => {
    // The Set-based rewrite of reconcileProfileTracks must not reorder, drop or
    // duplicate anything: running it twice has to equal running it once.
    const custom = addCustomProfile(
      createDefaultProfileStore(),
      "Writing",
    ).store;
    const writing = custom.profiles.find((profile) => profile.name === "Writing")!;
    const seeded = assignTracksToProfile(custom, "deep-work", [
      "track-3",
      "track-1",
      "track-2",
    ]);
    const withOverride = moveTrackToProfile(seeded, "track-2", writing.id);

    const once = reconcileProfileTracks(withOverride, [
      "track-1",
      "track-2",
      "track-3",
    ]);
    const twice = reconcileProfileTracks(once, [
      "track-1",
      "track-2",
      "track-3",
    ]);

    expect(twice.trackIdsByProfile).toEqual(once.trackIdsByProfile);
    // Manual order inside deep-work survives (override pulled track-2 out).
    expect(getProfileTrackIds(once, "deep-work")).toEqual([
      "track-3",
      "track-1",
    ]);
    expect(getProfileTrackIds(once, writing.id)).toEqual(["track-2"]);
  });

  it("does not duplicate a track that is already in its target profile", () => {
    const store = assignTracksToProfile(
      createDefaultProfileStore(),
      "deep-work",
      ["track-1", "track-1", "track-2"],
    );
    const reconciled = reconcileProfileTracks(store, ["track-1", "track-2"]);
    expect(getProfileTrackIds(reconciled, "deep-work")).toEqual([
      "track-1",
      "track-2",
    ]);
  });

  it("detects tracks shared with another profile", () => {    const custom = addCustomProfile(
      createDefaultProfileStore(),
      "Writing",
    ).store;
    const writing = custom.profiles.find((profile) => profile.name === "Writing");
    const withDeepWorkTrack = assignTracksToProfile(custom, "deep-work", [
      "track-1",
    ]);
    const shared = assignTracksToProfile(
      withDeepWorkTrack,
      writing!.id,
      ["track-1"],
    );

    expect(isTrackSharedWithAnotherProfile(shared, "deep-work", "track-1")).toBe(
      true,
    );
    expect(isTrackSharedWithAnotherProfile(shared, writing!.id, "track-1")).toBe(
      true,
    );
    expect(isTrackSharedWithAnotherProfile(shared, "deep-work", "track-2")).toBe(
      false,
    );
  });

  it("returns to Deep Work when an active custom profile is deleted", () => {
    const custom = addCustomProfile(createDefaultProfileStore(), "Planning");
    const active = setActiveProfile(custom.store, custom.profile!.id);
    const deleted = deleteCustomProfile(active, custom.profile!.id);

    expect(deleted.activeProfileId).toBe("deep-work");
    expect(deleted.profiles.some((profile) => profile.name === "Planning")).toBe(
      false,
    );
  });

  it("strictly enforces phonk in energizing and purges it from deep-work", () => {
    // Simulate a store where phonk track was accidentally in deep-work
    const store = createDefaultProfileStore();
    store.migrationComplete = true;
    store.trackIdsByProfile["deep-work"] = ["lofi-1", "phonk-1"];
    store.trackIdsByProfile["energizing"] = [];

    const reconciled = reconcileProfileTracks(
      store,
      ["lofi-1", "phonk-1"],
      { "phonk-1": "energizing", "lofi-1": "deep-work" },
    );

    expect(getProfileTrackIds(reconciled, "deep-work")).toEqual(["lofi-1"]);
    expect(getProfileTrackIds(reconciled, "energizing")).toEqual(["phonk-1"]);
  });

  it("identifies phonk as energetic and never chill", async () => {
    const { isPhonkTrack, isEnergeticTrack, isChillTrack } = await import(
      "./defaultTracks"
    );

    const phonkTrack: Track = {
      id: "youtube:phonk-123",
      title: "KORDHELL - Murder In My Mind",
      filename: "murder.mp3",
      path: "https://youtube.com/watch?v=phonk-123",
      extension: "youtube",
      source: "youtube",
      category: "PHONK",
    };

    const lofiTrack: Track = {
      id: "youtube:lofi-123",
      title: "Kupla - Apogee",
      filename: "apogee.mp3",
      path: "https://youtube.com/watch?v=lofi-123",
      extension: "youtube",
      source: "youtube",
      category: "LOFI",
    };

    expect(isPhonkTrack(phonkTrack)).toBe(true);
    expect(isEnergeticTrack(phonkTrack)).toBe(true);
    expect(isChillTrack(phonkTrack)).toBe(false);

    expect(isPhonkTrack(lofiTrack)).toBe(false);
    expect(isEnergeticTrack(lofiTrack)).toBe(false);
    expect(isChillTrack(lofiTrack)).toBe(true);
  });

  it("classifies Zdechły Osa, Limp Bizkit and Miękki Biszkopt as energetic and never chill", async () => {
    const { isEnergeticTrack, isChillTrack } = await import("./defaultTracks");

    const zdechlyOsaTrack: Track = {
      id: "youtube:osa-1",
      title: "Zdechły Osa - Patolove",
      filename: "patolove.mp3",
      path: "https://youtube.com/watch?v=osa-1",
      extension: "youtube",
      source: "youtube",
    };

    const limpBizkitTrack: Track = {
      id: "youtube:lb-1",
      title: "Limp Bizkit - Break Stuff",
      filename: "break-stuff.mp3",
      path: "https://youtube.com/watch?v=lb-1",
      extension: "youtube",
      source: "youtube",
    };

    const miekkiBiszkoptTrack: Track = {
      id: "youtube:mb-1",
      title: "Miękki Biszkopt - Rollin",
      filename: "rollin.mp3",
      path: "https://youtube.com/watch?v=mb-1",
      extension: "youtube",
      source: "youtube",
    };

    const punkTrack: Track = {
      id: "youtube:punk-1",
      title: "Dezerter - Ku Przyszłości",
      filename: "dezerter.mp3",
      path: "https://youtube.com/watch?v=punk-1",
      extension: "youtube",
      source: "youtube",
      category: "PUNK",
    };

    const neutralTrack: Track = {
      id: "file:podcast-1",
      title: "Episode 42: History Talk",
      filename: "ep42.mp3",
      path: "C:\\podcast\\ep42.mp3",
      extension: "mp3",
    };

    // All energetic tracks must be identified as energetic
    expect(isEnergeticTrack(zdechlyOsaTrack)).toBe(true);
    expect(isChillTrack(zdechlyOsaTrack)).toBe(false);

    expect(isEnergeticTrack(limpBizkitTrack)).toBe(true);
    expect(isChillTrack(limpBizkitTrack)).toBe(false);

    expect(isEnergeticTrack(miekkiBiszkoptTrack)).toBe(true);
    expect(isChillTrack(miekkiBiszkoptTrack)).toBe(false);

    expect(isEnergeticTrack(punkTrack)).toBe(true);
    expect(isChillTrack(punkTrack)).toBe(false);

    // Neutral track should not blindly default to chill
    expect(isChillTrack(neutralTrack)).toBe(false);
    expect(isEnergeticTrack(neutralTrack)).toBe(false);
  });

  it("moves track to target profile, purges from other profiles, and persists override", () => {
    const store = createDefaultProfileStore();
    store.trackIdsByProfile["deep-work"] = ["track-1", "track-2"];
    store.trackIdsByProfile["energizing"] = ["track-3"];

    const moved = moveTrackToProfile(store, "track-1", "energizing");

    expect(getProfileTrackIds(moved, "deep-work")).toEqual(["track-2"]);
    expect(getProfileTrackIds(moved, "energizing")).toEqual(["track-3", "track-1"]);
    expect(moved.userProfileOverrides?.["track-1"]).toBe("energizing");

    // Reconcile must respect the user's manual override even if default heuristic says deep-work
    const reconciled = reconcileProfileTracks(
      moved,
      ["track-1", "track-2", "track-3"],
      { "track-1": "deep-work", "track-2": "deep-work", "track-3": "energizing" },
    );

    expect(getProfileTrackIds(reconciled, "deep-work")).toEqual(["track-2"]);
    expect(getProfileTrackIds(reconciled, "energizing")).toEqual(["track-3", "track-1"]);
  });

  it("reorders tracks within a profile", () => {
    const store = createDefaultProfileStore();
    store.trackIdsByProfile["deep-work"] = ["track-a", "track-b", "track-c"];

    // Move track-c to the top (index 2 to index 0)
    const reordered = reorderProfileTracks(store, "deep-work", 2, 0);
    expect(getProfileTrackIds(reordered, "deep-work")).toEqual([
      "track-c",
      "track-a",
      "track-b",
    ]);

    // Move track-c down (index 0 to index 1)
    const reordered2 = reorderProfileTracks(reordered, "deep-work", 0, 1);
    expect(getProfileTrackIds(reordered2, "deep-work")).toEqual([
      "track-a",
      "track-c",
      "track-b",
    ]);
  });

  describe("moveProfileTrackById", () => {
    it("matches the UI splice when moving a track to a later slot", () => {
      // visible = [a, b, c, d]; move a (0) to 2 -> [b, c, a, d], i.e. the
      // moved track lands immediately AFTER the element that held slot 2.
      const store = createDefaultProfileStore();
      store.trackIdsByProfile["deep-work"] = ["a", "b", "c", "d"];
      const next = moveProfileTrackById(store, "deep-work", "a", "c", true);
      expect(getProfileTrackIds(next, "deep-work")).toEqual(["b", "c", "a", "d"]);
    });

    it("matches the UI splice when moving a track to an earlier slot", () => {
      // visible = [a, b, c, d]; move d (3) to 1 -> [a, d, b, c], i.e. the
      // moved track lands immediately BEFORE the element that held slot 1.
      const store = createDefaultProfileStore();
      store.trackIdsByProfile["deep-work"] = ["a", "b", "c", "d"];
      const next = moveProfileTrackById(store, "deep-work", "d", "b", false);
      expect(getProfileTrackIds(next, "deep-work")).toEqual(["a", "d", "b", "c"]);
    });

    it("reorders correctly even when the store holds stale ids the view skipped", () => {
      // Regression: the visible list is built by walking the stored ids and
      // SKIPPING ones that no longer resolve to a track, so visible[i] and
      // ids[i] are different elements as soon as a single stale id exists.
      // Splicing the store by the UI's numeric index then moved the wrong
      // track and scrambled the profile on the next refresh.
      const store = createDefaultProfileStore();
      store.trackIdsByProfile["deep-work"] = [
        "deleted-file",
        "a",
        "b",
        "c",
      ];
      // Visible list is [a, b, c]. The UI calls this with visible indices, so
      // the hook translates them to (movedId, targetId) before reaching here.
      const next = moveProfileTrackById(store, "deep-work", "a", "c", true);
      expect(getProfileTrackIds(next, "deep-work")).toEqual([
        "deleted-file",
        "b",
        "c",
        "a",
      ]);
      // Every real track survived — no scrambling, nothing lost.
      expect(getProfileTrackIds(next, "deep-work")).toEqual(
        expect.arrayContaining(["a", "b", "c"]),
      );
    });

    it("leaves the store untouched when the target is not a member", () => {
      const store = createDefaultProfileStore();
      store.trackIdsByProfile["deep-work"] = ["a", "b", "c"];
      const next = moveProfileTrackById(store, "deep-work", "a", "zzz", true);
      expect(getProfileTrackIds(next, "deep-work")).toEqual(["a", "b", "c"]);
    });

    it("is a no-op when the moved track is the target", () => {
      const store = createDefaultProfileStore();
      store.trackIdsByProfile["deep-work"] = ["a", "b", "c"];
      const next = moveProfileTrackById(store, "deep-work", "b", "b", true);
      expect(getProfileTrackIds(next, "deep-work")).toEqual(["a", "b", "c"]);
    });

    it("does not mutate the input store", () => {
      const store = createDefaultProfileStore();
      store.trackIdsByProfile["deep-work"] = ["a", "b", "c"];
      moveProfileTrackById(store, "deep-work", "a", "c", true);
      expect(getProfileTrackIds(store, "deep-work")).toEqual(["a", "b", "c"]);
    });
  });
});

