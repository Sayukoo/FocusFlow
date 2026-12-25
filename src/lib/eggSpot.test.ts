import { describe, expect, it } from "vitest";
import { companionSpot, FOOTER_HEIGHT } from "./companionSpot";
import { eggSpot } from "./eggSpot";
import { hiddenEgg, NO_KEEPSAKES, type HiddenEgg } from "./keepsakes";
import type { TerrainKind } from "./themes";

const TERRAINS: TerrainKind[] = ["hills", "pines", "peaks"];
const LARGE = { width: 360, height: 420 };
const EGG_WIDTH = 24;

/** The eggs of a whole month, each hidden somewhere else. */
const eggs = Array.from(
  { length: 30 },
  (_, day) =>
    hiddenEgg(NO_KEEPSAKES, `2026-11-${String(day + 1).padStart(2, "0")}`)!,
);

describe("eggSpot", () => {
  it("hides nothing in the two smallest windows", () => {
    const place = (view: "small" | "pill", egg: HiddenEgg) =>
      eggSpot(egg, view, "hills", { width: 300, height: 136 }, false, null);
    expect(place("small", eggs[0])).toBeNull();
    expect(place("pill", eggs[0])).toBeNull();
  });

  it.each(TERRAINS)("keeps off the controls and the session on %s", (terrain) => {
    const companion = companionSpot("large", terrain, LARGE, null);
    for (const egg of eggs) {
      const mini = eggSpot(egg, "large", terrain, LARGE, false, companion)!;
      expect(mini.bottom).toBeGreaterThanOrEqual(FOOTER_HEIGHT.large);
      expect(mini.x + EGG_WIDTH / 2).toBeLessThan(companion.x - companion.size / 2);

      const scene = { width: 1120, height: 760 };
      const full = eggSpot(egg, "full", terrain, scene, true, null)!;
      expect(full.bottom).toBeGreaterThanOrEqual(FOOTER_HEIGHT.full);
      expect(full.x).toBeLessThan(scene.width / 2 - 200);
    }
  });

  it("moves to the companion while a list covers the hills", () => {
    const companion = companionSpot("large", "hills", LARGE, null);
    const spot = eggSpot(eggs[0], "large", "hills", LARGE, true, companion)!;
    expect(spot.x).toBeGreaterThan(companion.x);
    expect(spot.x).toBeLessThan(LARGE.width);
    expect(eggSpot(eggs[0], "large", "hills", LARGE, true, null)).toBeNull();
  });
});
