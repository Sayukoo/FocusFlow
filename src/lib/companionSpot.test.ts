import { describe, expect, it } from "vitest";
import { companionSpot, FOOTER_HEIGHT } from "./companionSpot";
import { miniSizeBox } from "./miniWindow";
import type { TerrainKind } from "./themes";

const TERRAINS: TerrainKind[] = ["hills", "pines", "peaks"];

describe("companionSpot", () => {
  it.each(TERRAINS)("fits into every mini window on %s", (terrain) => {
    for (const view of ["large", "small", "pill"] as const) {
      const scene = miniSizeBox(view, true);
      const { x, bottom, size } = companionSpot(view, terrain, scene, null);
      expect(x - size / 2).toBeGreaterThanOrEqual(0);
      expect(x + size / 2).toBeLessThanOrEqual(scene.width);
      expect(bottom).toBeGreaterThanOrEqual(FOOTER_HEIGHT[view]);
      // The drawing leaves 3 % of its height below the feet.
      expect(bottom + size * 0.97).toBeLessThanOrEqual(scene.height + 0.01);
    }
  });

  it.each(TERRAINS)("stands right of the session in the full window on %s", (terrain) => {
    for (const scene of [
      { width: 640, height: 560 },
      { width: 1120, height: 760 },
      { width: 1920, height: 1040 },
    ]) {
      const { x, bottom, size } = companionSpot("full", terrain, scene, null);
      expect(x).toBeGreaterThanOrEqual(scene.width * 0.72);
      expect(x).toBeLessThanOrEqual(scene.width * 0.9);
      expect(bottom).toBeGreaterThanOrEqual(FOOTER_HEIGHT.full);
      expect(size).toBeGreaterThanOrEqual(80);
      expect(size).toBeLessThanOrEqual(124);
    }
  });

  it("sits on top of a visible player", () => {
    const perch = { width: 300, height: 80, right: 24, bottom: 110 };
    const scene = { width: 1120, height: 760 };
    const { x, bottom, size } = companionSpot("full", "hills", scene, perch);
    expect(bottom).toBe(190);
    expect(x + size / 2).toBeLessThanOrEqual(scene.width - perch.right);
    expect(x - size / 2).toBeGreaterThanOrEqual(
      scene.width - perch.right - perch.width,
    );
  });
});
