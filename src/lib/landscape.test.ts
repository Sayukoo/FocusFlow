import { describe, expect, it } from "vitest";
import {
  findHilltop,
  getLandscape,
  getSnow,
  LAND_SHARE,
  LANDSCAPE_HEIGHT,
  ridgeHeight,
} from "./landscape";
import type { TerrainKind } from "./themes";

const TERRAINS: TerrainKind[] = ["hills", "pines", "peaks"];
const SCENE = { width: 1120, height: 760 };

describe.each(TERRAINS)("terrain: %s", (terrain) => {
  it("finds the highest point of a stretch", () => {
    const top = findHilltop(terrain, 2, SCENE, 700, 1000);
    expect(top.x).toBeGreaterThanOrEqual(700);
    expect(top.x).toBeLessThanOrEqual(1000);
    for (let x = 700; x <= 1000; x += 25) {
      expect(ridgeHeight(terrain, 2, SCENE, x)).toBeLessThanOrEqual(top.bottom + 1);
    }
    expect(top.bottom).toBeLessThanOrEqual(SCENE.height * LAND_SHARE * 1.5);
  });

  it("lies under snow that is deep on the tops and gone in the hollows", () => {
    const caps = getSnow(terrain);
    expect(getSnow(terrain)).toBe(caps);
    expect(caps).toHaveLength(getLandscape(terrain).ridges.length);
    for (const cap of caps) {
      const [upper, lower] = cap
        .slice(1, -1)
        .split("L")
        .map((point) => point.split(" ").map(Number))
        .reduce<[Map<number, number>, Map<number, number>]>(
          ([ridge, edge], [x, y]) => {
            (ridge.has(x) ? edge : ridge).set(x, y);
            return [ridge, edge];
          },
          [new Map(), new Map()],
        );
      const depths = [...upper].map(([x, y]) => ({ y, depth: lower.get(x)! - y }));
      const highest = depths.reduce((a, b) => (b.y < a.y ? b : a));
      const lowest = depths.reduce((a, b) => (b.y > a.y ? b : a));
      expect(highest.depth).toBeGreaterThan(10);
      expect(lowest.depth).toBeCloseTo(0, 0);
      expect(Math.min(...depths.map(({ depth }) => depth))).toBeGreaterThanOrEqual(0);
      expect(highest.y + highest.depth).toBeLessThan(LANDSCAPE_HEIGHT);
    }
  });
});
