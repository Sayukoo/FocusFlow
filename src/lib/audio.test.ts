import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchRemotePlaylistTracks,
  findTrackIndex,
  formatClock,
  formatRemaining,
  formatTimerLabel,
  loadPlayerSnapshot,
  loadFavoriteTrackIds,
  loadRemoteTracks,
  nextTrackIndex,
  parseRemoteLink,
  parseYouTubeVideoId,
  previousTrackIndex,
  sanitizeTitle,
  savePlayerSnapshot,
  saveFavoriteTrackIds,
  uniqueFilename,
} from "./audio";
import { DEFAULT_TIMER_SETTINGS, type Track } from "../types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("previousTrackIndex", () => {
  it("wraps to the LAST track when the current track is not in the queue", () => {
    // Regression: findTrackIndex returns -1 for a track outside the active
    // queue, and (-1 - 1 + n) % n resolved to n - 2 — "previous" jumped to the
    // second-to-last track while "next" correctly went to the first.
    expect(previousTrackIndex(-1, 3)).toBe(2);
    expect(previousTrackIndex(-1, 2)).toBe(1);
    expect(previousTrackIndex(-1, 1)).toBe(0);
  });

  it("still wraps normally for a valid index", () => {
    expect(previousTrackIndex(0, 3)).toBe(2);
    expect(previousTrackIndex(2, 3)).toBe(1);
  });

  it("returns -1 for an empty queue", () => {
    expect(previousTrackIndex(0, 0)).toBe(-1);
  });
});

describe("loadRemoteTracks", () => {
  it("never throws when localStorage access is blocked", () => {
    // Regression: the first two `localStorage.getItem` calls sat OUTSIDE the
    // try/catch, so a restricted storage context (private mode) threw during
    // startup and took the whole app down.
    const getItem = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new DOMException("denied", "SecurityError");
      });
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("denied", "SecurityError");
      });

    expect(() => loadRemoteTracks()).not.toThrow();
    expect(loadRemoteTracks()).toEqual([]);

    getItem.mockRestore();
    setItem.mockRestore();
  });

  it("still reads a stored library when storage works", () => {
    localStorage.clear();
    localStorage.setItem(
      "focusflow.remote-library",
      JSON.stringify([
        {
          id: "youtube:abcdefghijk",
          title: "Test",
          filename: "Test",
          path: "https://youtu.be/abcdefghijk",
          extension: "youtube",
          source: "youtube",
          url: "https://youtu.be/abcdefghijk",
        },
      ]),
    );

    const tracks = loadRemoteTracks();
    expect(tracks.some((t) => t.id === "youtube:abcdefghijk")).toBe(true);
  });

  it("persists legacy-only tracks before dropping the legacy key", () => {
    // Regression (permanent data loss): the migration merged the legacy key
    // into memory but the write-back was gated on flags that are NOT set for
    // ordinary legacy tracks, while the legacy key was removed unconditionally.
    // A track that only ever existed under `focusflow.youtube-library` was
    // therefore visible for exactly one launch and then gone forever — and
    // `pruneUnknownTrackIds` also stripped its profile assignment.
    localStorage.clear();

    const legacyTrack = {
      id: "youtube:legacyonly1",
      title: "Legacy only",
      filename: "Legacy only",
      path: "https://youtu.be/legacyonly1",
      extension: "youtube",
      source: "youtube",
      url: "https://youtu.be/legacyonly1",
    };
    localStorage.setItem(
      "focusflow.youtube-library",
      JSON.stringify([legacyTrack]),
    );

    const firstLaunch = loadRemoteTracks();
    expect(firstLaunch.some((t) => t.id === legacyTrack.id)).toBe(true);

    // The merged result must now be on disk in the CURRENT key...
    const persisted = JSON.parse(
      localStorage.getItem("focusflow.remote-library") ?? "[]",
    ) as { id: string }[];
    expect(persisted.some((t) => t.id === legacyTrack.id)).toBe(true);

    // ...and the legacy key is gone.
    expect(localStorage.getItem("focusflow.youtube-library")).toBeNull();

    // Second launch still has it.
    const secondLaunch = loadRemoteTracks();
    expect(secondLaunch.some((t) => t.id === legacyTrack.id)).toBe(true);
  });

  it("does not resurrect a deleted legacy track on the next launch", () => {
    // The other side of the migration: once the legacy key is dropped, a track
    // the user deleted must stay deleted.
    localStorage.clear();
    localStorage.setItem(
      "focusflow.youtube-library",
      JSON.stringify([
        {
          id: "youtube:keepme1234",
          title: "Keep",
          filename: "Keep",
          path: "https://youtu.be/keepme1234",
          extension: "youtube",
          source: "youtube",
          url: "https://youtu.be/keepme1234",
        },
      ]),
    );

    loadRemoteTracks();
    const afterMigration = JSON.parse(
      localStorage.getItem("focusflow.remote-library") ?? "[]",
    ) as { id: string }[];

    // Simulate the user's delete through the current key only.
    localStorage.setItem(
      "focusflow.remote-library",
      JSON.stringify(afterMigration.filter((t) => t.id !== "youtube:keepme1234")),
    );

    const afterDelete = loadRemoteTracks();
    expect(afterDelete.some((t) => t.id === "youtube:keepme1234")).toBe(false);
  });
});

describe("formatClock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3599)).toBe("59:59");
  });
});

describe("formatRemaining", () => {
  it("counts up for infinity", () => {
    expect(formatRemaining(125, "infinity")).toBe("2:05");
  });

  it("counts down for presets", () => {
    expect(formatRemaining(60, 25)).toBe("24:00");
    expect(formatRemaining(25 * 60, 25)).toBe("0:00");
  });
});

describe("formatTimerLabel", () => {
  it("shows elapsed time for infinite sessions", () => {
    expect(
      formatTimerLabel(125, {
        ...DEFAULT_TIMER_SETTINGS,
        kind: "infinite",
        durationMinutes: null,
        goal: "",
        miniGoals: [],
      }),
    ).toBe("2:05");
  });

  it("shows remaining time for timer sessions", () => {
    expect(
      formatTimerLabel(60, {
        ...DEFAULT_TIMER_SETTINGS,
        kind: "timer",
        durationMinutes: 60,
        goal: "",
        miniGoals: [],
      }),
    ).toBe("59:00");
  });

  it("shows the active interval phase countdown", () => {
    const settings = {
      ...DEFAULT_TIMER_SETTINGS,
      kind: "intervals" as const,
      durationMinutes: 25,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      goal: "",
      miniGoals: [],
    };

    expect(formatTimerLabel(60, settings)).toBe("24:00");
    expect(formatTimerLabel(25 * 60, settings)).toBe("5:00");
    expect(formatTimerLabel(30 * 60, settings)).toBe("25:00");
  });
});

describe("uniqueFilename", () => {
  it("returns original when free", () => {
    expect(uniqueFilename(["a.mp3"], "b.mp3")).toBe("b.mp3");
  });

  it("adds numeric suffix on collision", () => {
    expect(uniqueFilename(["song.mp3"], "song.mp3")).toBe("song (1).mp3");
    expect(uniqueFilename(["song.mp3", "song (1).mp3"], "song.mp3")).toBe(
      "song (2).mp3",
    );
  });
});

describe("queue helpers", () => {
  const tracks: Track[] = [
    {
      id: "1",
      title: "One",
      filename: "one.mp3",
      path: "/one.mp3",
      extension: "mp3",
    },
    {
      id: "2",
      title: "Two",
      filename: "two.mp3",
      path: "/two.mp3",
      extension: "mp3",
    },
  ];

  it("wraps next and previous", () => {
    expect(nextTrackIndex(0, 2)).toBe(1);
    expect(nextTrackIndex(1, 2)).toBe(0);
    expect(previousTrackIndex(0, 2)).toBe(1);
    expect(previousTrackIndex(1, 2)).toBe(0);
  });

  it("finds track index", () => {
    expect(findTrackIndex(tracks, "2")).toBe(1);
    expect(findTrackIndex(tracks, null)).toBe(-1);
  });
});

describe("sanitizeTitle", () => {
  it("cleans separators", () => {
    expect(sanitizeTitle("deep_work-flow.mp3")).toBe("deep work flow");
  });
});

describe("parseYouTubeVideoId", () => {
  it("accepts common YouTube URL formats", () => {
    expect(parseYouTubeVideoId("https://www.youtube.com/watch?v=vWjl07A3rZg")).toBe(
      "vWjl07A3rZg",
    );
    expect(parseYouTubeVideoId("https://youtu.be/vWjl07A3rZg?t=12")).toBe(
      "vWjl07A3rZg",
    );
    expect(parseYouTubeVideoId("youtube.com/shorts/vWjl07A3rZg")).toBe(
      "vWjl07A3rZg",
    );
  });

  it("rejects non-YouTube and incomplete links", () => {
    expect(parseYouTubeVideoId("https://example.com/watch?v=vWjl07A3rZg")).toBeNull();
    expect(parseYouTubeVideoId("not a link")).toBeNull();
  });
});

describe("parseRemoteLink", () => {
  it("recognizes Spotify, YouTube playlist, and SoundCloud links", () => {
    expect(parseRemoteLink("https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC")).toMatchObject({
      provider: "spotify",
      providerId: "4uLU6hMCjMI75M1A2tKUQC",
      providerKind: "track",
    });
    expect(parseRemoteLink("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")).toMatchObject({
      provider: "spotify",
      providerId: "37i9dQZF1DXcBWIGoYBM5M",
      providerKind: "playlist",
    });
    expect(parseRemoteLink("https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy")).toMatchObject({
      provider: "spotify",
      providerId: "4aawyAB9vmqN3uQ7FjRGTy",
      providerKind: "album",
    });
    expect(parseRemoteLink("https://www.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj")).toMatchObject({
      provider: "youtube",
      providerId: "PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj",
      providerKind: "playlist",
      playlistId: "PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj",
    });
    expect(parseRemoteLink("https://music.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj")).toMatchObject({
      provider: "youtube",
      providerId: "PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj",
      providerKind: "playlist",
      playlistId: "PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj",
    });
    expect(parseRemoteLink("https://music.youtube.com/watch?v=ekr2nIex040&list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj")).toMatchObject({
      provider: "youtube",
      providerId: "PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj",
      providerKind: "playlist",
      playlistId: "PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj",
      videoId: "ekr2nIex040",
    });
    expect(parseRemoteLink("https://music.youtube.com/playlist?list=OLAK5uy_kQ154vGz3w")).toMatchObject({
      provider: "youtube",
      providerId: "OLAK5uy_kQ154vGz3w",
      providerKind: "playlist",
      playlistId: "OLAK5uy_kQ154vGz3w",
    });
    expect(parseRemoteLink("https://music.youtube.com/watch?v=ekr2nIex040&list=RDekr2nIex040")).toMatchObject({
      provider: "youtube",
      providerId: "RDekr2nIex040",
      providerKind: "playlist",
      playlistId: "RDekr2nIex040",
      videoId: "ekr2nIex040",
    });
    expect(parseRemoteLink("https://open.spotify.com/intl-pl/track/4uLU6hMCjMI75M1A2tKUQC")).toMatchObject({
      provider: "spotify",
      providerKind: "track",
    });
    expect(parseRemoteLink("https://soundcloud.com/artist/late-night-focus")).toMatchObject({
      provider: "soundcloud",
    });
    expect(
      parseRemoteLink(
        "https://www.tiktok.com/@lofi.1hour/video/7649770990515326216",
      ),
    ).toMatchObject({
      provider: "tiktok",
      providerId: "7649770990515326216",
      providerKind: "video",
    });
  });

  it("rejects unsupported streaming links", () => {
    expect(parseRemoteLink("https://example.com/audio.mp3")).toBeNull();
  });
});

describe("favorite persistence", () => {
  it("round-trips unique track ids through local storage", () => {
    saveFavoriteTrackIds(["one", "two", "one"]);
    expect(loadFavoriteTrackIds()).toEqual(["one", "two"]);
  });

  it("ignores malformed stored values", () => {
    localStorage.setItem("focusflow.favorites", JSON.stringify(["one", 2, null]));
    expect(loadFavoriteTrackIds()).toEqual(["one"]);
    localStorage.setItem("focusflow.favorites", "{broken");
    expect(loadFavoriteTrackIds()).toEqual([]);
  });
});

describe("timer snapshot persistence", () => {
  it("round-trips editable mini-goal progress", () => {
    const timerSettings = {
      ...DEFAULT_TIMER_SETTINGS,
      kind: "timer" as const,
      durationMinutes: 25,
      pauseWhenMusicPaused: true,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      goal: "Finish the outline",
      miniGoals: [
        {
          id: "mini-goal-1",
          text: "Review the document",
          completed: true,
        },
      ],
    };

    savePlayerSnapshot({
      currentTrackId: null,
      volume: 0.72,
      mode: "energizing",
      durationPreset: 25,
      timerSettings,
      playbackRate: 1.3,
      repeatEnabled: true,
    });

    const snapshot = loadPlayerSnapshot();
    expect(snapshot.timerSettings).toEqual(timerSettings);
    expect(snapshot.playbackRate).toBe(1.3);
    expect(snapshot.repeatEnabled).toBe(true);
  });
});

describe("fetchRemotePlaylistTracks", () => {
  it("imports Spotify album entries with valid playback URLs from a localized embed link", async () => {
    const album = "4aawyAB9vmqN3uQ7FjRGTy";
    const track = "6OmhkSOpvYBokMKQxpIGx2";
    const episode = "7makk4oTQel546B0PZlDM5";
    const entity = {
      title: "Przykład",
      trackList: [
        { uri: `spotify:track:${track}`, title: "Utwór" },
        { uid: "row-id", title: "Niedostępny wpis" },
        { uri: `spotify:episode:${episode}`, title: "Odcinek" },
      ],
    };
    const payload = { props: { pageProps: { state: { data: { entity } } } } };
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(`<script type="application/json" id="__NEXT_DATA__">${JSON.stringify(payload)}</script>`),
    );
    const parsed = parseRemoteLink(`https://open.spotify.com/intl-pl/embed/album/${album}?si=tracking`);
    expect(parsed?.url).toBe(`https://open.spotify.com/album/${album}`);
    expect(parseRemoteLink(`spotify:album:${album}`)).toEqual(parsed);
    if (!parsed) throw new Error("Expected parsed album link");

    const entries = await fetchRemotePlaylistTracks(parsed);

    expect(fetchSpy).toHaveBeenCalledWith(`https://open.spotify.com/embed/album/${album}`, expect.any(Object));
    expect(entries.map(({ url, playlistId }) => [url, playlistId])).toEqual([
      [`https://open.spotify.com/track/${track}`, album],
      [`https://open.spotify.com/episode/${episode}`, album],
    ]);
  });

  it("returns empty array for non-playlist links", async () => {
    const parsed = parseRemoteLink("https://soundcloud.com/artist/track");
    if (!parsed) throw new Error("Expected parsed link");
    const tracks = await fetchRemotePlaylistTracks(parsed);
    expect(tracks).toEqual([]);
  });

  it("extracts multiple videos from YouTube's lockup playlist payload", async () => {
    const lockup = (videoId: string, title: string) => ({
      lockupViewModel: {
        contentId: videoId,
        contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
        metadata: {
          lockupMetadataViewModel: {
            title: { content: title },
          },
        },
        rendererContext: {
          accessibilityContext: {
            label: `${title} 4 minutes`,
          },
        },
      },
    });
    const html = `<script>var ytInitialData = ${JSON.stringify({
      contents: {
        playlist: [
          lockup("vWjl07A3rZg", "First song"),
          lockup("ekr2nIex040", "Second song"),
        ],
      },
    })};</script>`;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(html));
    const url =
      "https://www.youtube.com/playlist?list=PL_REGRESSION_123";
    const parsed = parseRemoteLink(url);
    if (!parsed) throw new Error("Expected parsed playlist link");

    const tracks = await fetchRemotePlaylistTracks(parsed);

    expect(fetchSpy).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ headers: expect.any(Object) }),
    );
    expect(tracks).toHaveLength(2);
    expect(tracks.map((track) => track.title)).toEqual([
      "First song",
      "Second song",
    ]);
    expect(
      tracks.every((track) => track.playlistId === "PL_REGRESSION_123"),
    ).toBe(true);
  });
});
