import { describe, expect, it } from "vitest";
import type { Track } from "../types";
import {
  isChillTrack,
  isEnergeticTrack,
  isPhonkTrack,
  normalizeMusicSearchText,
} from "./defaultTracks";

function track(title: string, extra: Partial<Track> = {}): Track {
  return {
    id: `test:${title}`,
    title,
    filename: title,
    path: "",
    extension: "youtube",
    source: "youtube",
    url: "",
    ...extra,
  };
}

describe("normalizeMusicSearchText", () => {
  it("preserves the Artist - Title separator", () => {
    // The leading-artist heuristic depends on this separator surviving.
    expect(normalizeMusicSearchText("Aso - Dreamer")).toBe("aso - dreamer");
  });

  it("folds Polish diacritics", () => {
    expect(normalizeMusicSearchText("L'indécis")).toBe("l indecis");
  });
});

describe("energetic vs chill classification", () => {
  it("does not treat ordinary words in a TITLE as energetic artists", () => {
    // Regression: "bones", "hunter", "kat", "kali", "vader" etc. are real
    // artist names but also everyday vocabulary, and they matched ANYWHERE in
    // the string — so a chill track called "Bones" was filed as Energetic and
    // (because isChillTrack bails out on energetic) removed from Chill.
    // A leading "Bones - …" is still honoured, since that is a real
    // Artist - Title shape; the word must not match on its own.
    for (const title of [
      "Bones",
      "Hunter",
      "Kat",
      "Kali",
      "Vader",
      "Mata",
      "Some Song - Bones",
      "Late Night - Kali",
    ]) {
      expect(isEnergeticTrack(track(title))).toBe(false);
      expect(isChillTrack(track(title))).toBe(false); // unknown, but NOT energetic
    }
  });

  it("still recognises those names in the leading artist position", () => {
    expect(isEnergeticTrack(track("Bones - Some Rap Track"))).toBe(true);
    expect(isEnergeticTrack(track("Vader - Dark Song"))).toBe(true);
  });

  it("still recognises unambiguous artists anywhere in the string", () => {
    expect(isEnergeticTrack(track("a beat by Kordhell"))).toBe(true);
    expect(isEnergeticTrack(track("INTERWORLD - METAMORPHOSIS"))).toBe(true);
  });

  it("keeps the default lofi pack in the chill profile", () => {
    expect(isChillTrack(track("Aso - Dreamer"))).toBe(true);
    expect(isChillTrack(track("Purrple Cat - Peace"))).toBe(true);
    expect(isChillTrack(track("L'indécis - Passage"))).toBe(true);
  });

  it("never classifies a phonk track as chill", () => {
    expect(isPhonkTrack(track("PANTHER PHONK - Summer Love"))).toBe(true);
    expect(isChillTrack(track("PANTHER PHONK - Summer Love"))).toBe(false);
  });
});
