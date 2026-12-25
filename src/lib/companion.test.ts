import { describe, expect, it } from "vitest";
import { companionMood, isOutfitUnlocked } from "./companion";
import { greetingCue, lineFor, pettingLine } from "./companionLines";

describe("companionMood", () => {
  it("works when the user works and rests when they rest", () => {
    const state = { isPlaying: true, phase: "work" as const, drowsy: true };
    expect(companionMood(state)).toBe("focus");
    expect(companionMood({ ...state, phase: "break" })).toBe("rest");
    // A session without phases counts as work.
    expect(companionMood({ ...state, phase: null })).toBe("focus");
  });

  it("dozes off only while nothing plays", () => {
    expect(companionMood({ isPlaying: false, phase: "work", drowsy: false })).toBe("idle");
    expect(companionMood({ isPlaying: false, phase: "work", drowsy: true })).toBe("asleep");
  });
});

it("unlocks outfits with focus time", () => {
  expect(isOutfitUnlocked("none", 0)).toBe(true);
  expect(isOutfitUnlocked("scarf", 2 * 3600 - 1)).toBe(false);
  expect(isOutfitUnlocked("scarf", 2 * 3600)).toBe(true);
});

describe("companion lines", () => {
  it("does not repeat itself", () => {
    let previous: string | null = null;
    for (let i = 0; i < 40; i += 1) {
      const line: string = lineFor("focus", previous);
      expect(line).not.toBe(previous);
      previous = line;
    }
    expect(pettingLine("cat", "Mrrr…", () => 0)).not.toBe("Mrrr…");
    // With a single line there is nothing else to say.
    expect(lineFor("star", lineFor("star"))).toBe(lineFor("star"));
  });

  it("greets by the time of day", () => {
    const at = (hour: number) => greetingCue(new Date(2026, 5, 1, hour));
    expect([at(3), at(8), at(14), at(20), at(23)]).toEqual([
      "night",
      "morning",
      "day",
      "evening",
      "night",
    ]);
  });
});
