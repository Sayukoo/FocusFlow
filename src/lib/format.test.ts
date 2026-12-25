import { describe, expect, it } from "vitest";
import { formatClock, formatRate, tracksLabel } from "./format";
import {
  findHilltop,
  getLandscape,
  LAND_SHARE,
  LANDSCAPE_HEIGHT,
  ridgeHeight,
} from "./landscape";
import { matchesQuery } from "./search";
import { sunArcPath, sunPosition } from "./sunPath";

describe("format", () => {
  it("formats track positions", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(187.9)).toBe("3:07");
    expect(formatClock(3_729)).toBe("1:02:09");
    expect(formatClock(Number.NaN)).toBe("0:00");
    expect(formatClock(-3)).toBe("0:00");
  });

  it("uses Polish plural forms", () => {
    expect([1, 2, 5, 12, 22, 112].map(tracksLabel)).toEqual([
      "1 utwór",
      "2 utwory",
      "5 utworów",
      "12 utworów",
      "22 utwory",
      "112 utworów",
    ]);
  });

  it("formats playback rates", () => {
    expect(formatRate(1)).toBe("1×");
    expect(formatRate(1.25)).toBe("1,25×");
  });
});

describe("search", () => {
  it("ignores case, accents and word order", () => {
    expect(matchesQuery("Zdechły Osa - Patolove", "osa zdechly")).toBe(true);
    expect(matchesQuery("Żółw", "zolw")).toBe(true);
    expect(matchesQuery("Limp Bizkit - Rollin", "limp osa")).toBe(false);
  });
});

describe("scene geometry", () => {
  it("moves the sun up, over and down", () => {
    const [start, noon, end] = [0, 0.5, 1].map(sunPosition);
    expect(start.x).toBeLessThan(noon.x);
    expect(noon.x).toBeLessThan(end.x);
    expect(noon.y).toBeLessThan(start.y);
    expect(start.y).toBeCloseTo(end.y);
    expect(sunPosition(7)).toEqual(end);
    expect(sunArcPath(2).match(/[ML]/g)).toHaveLength(3);
  });

  it("draws the same four layers every time", () => {
    for (const kind of ["hills", "pines", "peaks"] as const) {
      const landscape = getLandscape(kind);
      expect(landscape.paths).toHaveLength(4);
      expect(getLandscape(kind)).toBe(landscape);
      for (const path of landscape.paths) {
        expect(path.startsWith(`M0 ${LANDSCAPE_HEIGHT}`)).toBe(true);
        expect(path).not.toContain("NaN");
      }
    }
  });

  it("finds ground to stand on inside the terrain, in windows of any shape", () => {
    for (const scene of [
      { width: 360, height: 420 },
      { width: 300, height: 136 },
      { width: 1280, height: 800 },
      { width: 2560, height: 700 },
    ]) {
      const from = scene.width * 0.7;
      const to = scene.width * 0.9;
      const spot = findHilltop("hills", 2, scene, from, to);
      expect(spot.x).toBeGreaterThanOrEqual(from);
      expect(spot.x).toBeLessThanOrEqual(to);
      expect(spot.bottom).toBeGreaterThan(0);
      expect(spot.bottom).toBe(ridgeHeight("hills", 2, scene, spot.x));
      // Wide, flat windows scale the terrain past its box, never below it.
      const land = Math.max(scene.height * LAND_SHARE, (scene.width * 520) / 1600);
      expect(spot.bottom).toBeLessThan(land);
    }
  });
});
