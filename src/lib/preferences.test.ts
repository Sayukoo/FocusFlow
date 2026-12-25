import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  loadAmbientLevels,
  loadPreferences,
  MAX_COMPANION_NAME,
  MIN_MINI_OPACITY,
  normalizeAmbientLevels,
  normalizePreferences,
  saveAmbientLevels,
  savePreferences,
  SILENT_AMBIENT,
} from "./preferences";
import {
  addThought,
  createThought,
  loadThoughts,
  MAX_THOUGHTS,
  normalizeThoughts,
  saveThoughts,
} from "./thoughts";

afterEach(() => localStorage.clear());

describe("preferences", () => {
  it("falls back field by field on damaged data", () => {
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(
      normalizePreferences({ theme: "neon", dimWhenIdle: false, backgroundMotion: "yes" }),
    ).toEqual({ ...DEFAULT_PREFERENCES, dimWhenIdle: false });
    expect(
      normalizePreferences({
        miniSize: "huge",
        miniCorner: "bottom-left",
        miniOpacity: 0,
        companion: "dragon",
        companionName: "x".repeat(99),
      }),
    ).toEqual({
      ...DEFAULT_PREFERENCES,
      miniCorner: "bottom-left",
      miniOpacity: MIN_MINI_OPACITY,
      companionName: "x".repeat(MAX_COMPANION_NAME),
    });
    localStorage.setItem("focusflow.preferences", "{broken");
    expect(loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });

  it("round-trips through storage", () => {
    const preferences = { ...DEFAULT_PREFERENCES, theme: "auto" as const };
    savePreferences(preferences);
    expect(loadPreferences()).toEqual(preferences);
  });

  it("clamps ambient levels and ignores unknown sounds", () => {
    expect(normalizeAmbientLevels({ rain: 4, wind: -1, fire: Number.NaN, cafe: 1 })).toEqual({
      ...SILENT_AMBIENT,
      rain: 1,
    });
    saveAmbientLevels({ ...SILENT_AMBIENT, waves: 0.4 });
    expect(loadAmbientLevels().waves).toBe(0.4);
  });
});

describe("parked thoughts", () => {
  it("cleans the text and rejects empty thoughts", () => {
    expect(createThought("   ")).toBeNull();
    expect(createThought("  kupić \n mleko ", 5)).toMatchObject({
      text: "kupić mleko",
      createdAt: 5,
    });
  });

  it("keeps the newest entries first, up to the limit", () => {
    let thoughts = normalizeThoughts([]);
    for (let i = 0; i < MAX_THOUGHTS + 5; i += 1) {
      thoughts = addThought(thoughts, createThought(`myśl ${i}`)!);
    }
    expect(thoughts).toHaveLength(MAX_THOUGHTS);
    expect(thoughts[0].text).toBe(`myśl ${MAX_THOUGHTS + 4}`);
    saveThoughts(thoughts);
    expect(loadThoughts()).toEqual(thoughts);
  });

  it("drops damaged and duplicate entries", () => {
    expect(
      normalizeThoughts([
        { id: "a", text: "pierwsza", createdAt: 1 },
        { id: "a", text: "duplikat", createdAt: 2 },
        { id: "b", text: "  " },
        "tekst",
        null,
      ]),
    ).toEqual([{ id: "a", text: "pierwsza", createdAt: 1 }]);
  });
});
