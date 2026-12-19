import { afterEach, describe, expect, it, vi } from "vitest";
import type { Track } from "../types";
import {
  isObjectUrl,
  revokeBrowserTrackUrl,
  revokeBrowserTrackUrls,
} from "./browserTracks";

function browserTrack(url: string): Track {
  return {
    id: url,
    title: "Local file",
    filename: "local.mp3",
    path: url,
    extension: "mp3",
    source: "browser",
  };
}

function managedTrack(): Track {
  return {
    id: "C:/Music/track.mp3",
    title: "Managed",
    filename: "track.mp3",
    path: "C:/Music/track.mp3",
    extension: "mp3",
    source: "managed",
  };
}

describe("browser track object URLs", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("recognizes only object URLs", () => {
    expect(isObjectUrl(browserTrack("blob:abc"))).toBe(true);
    // Tauri tracks use the asset:// protocol — those must never be revoked.
    expect(isObjectUrl(managedTrack())).toBe(false);
    expect(isObjectUrl(browserTrack("https://example.com/a.mp3"))).toBe(false);
  });

  it("revokes an object URL exactly once per track", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const track = browserTrack("blob:one");

    revokeBrowserTrackUrl(track);

    expect(revoke).toHaveBeenCalledWith("blob:one");
  });

  it("leaves Tauri asset paths alone", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    revokeBrowserTrackUrls([managedTrack(), managedTrack()]);

    expect(revoke).not.toHaveBeenCalled();
  });

  it("releases every browser blob in the list", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    revokeBrowserTrackUrls([
      browserTrack("blob:a"),
      managedTrack(),
      browserTrack("blob:b"),
    ]);

    expect(revoke).toHaveBeenCalledTimes(2);
    expect(revoke).toHaveBeenCalledWith("blob:a");
    expect(revoke).toHaveBeenCalledWith("blob:b");
  });

  it("survives a revokeObjectURL implementation that throws", () => {
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {
      throw new Error("already revoked");
    });

    expect(() => revokeBrowserTrackUrls([browserTrack("blob:a")])).not.toThrow();
  });
});
