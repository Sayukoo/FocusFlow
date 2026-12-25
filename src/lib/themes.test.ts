import { describe, expect, it } from "vitest";
import { contrastRatio, hexToHsl, hslToHex, mix } from "./color";
import {
  applyPalette,
  nightfall,
  paletteFromCover,
  resolvePalette,
  resolveThemeId,
  THEMES,
  type ThemePalette,
} from "./themes";

const covers = [
  { primary: "#ff2200", secondary: "#ffee00", tertiary: "#00ffcc" },
  { primary: "#f5f5f5", secondary: "#ffffff", tertiary: "#eeeeee" },
  { primary: "#000000", secondary: "#0a0a0a", tertiary: "#111111" },
  { primary: "#1db954", secondary: "#8a2be2", tertiary: "#ff69b4" },
];

const palettes: Array<[string, ThemePalette]> = [
  ...THEMES.map(({ id, palette }): [string, ThemePalette] => [id, palette]),
  ...covers.map((cover): [string, ThemePalette] => [
    `cover ${cover.primary}`,
    paletteFromCover(cover),
  ]),
].flatMap(([name, palette]): Array<[string, ThemePalette]> => [
  [name, palette],
  [`${name}, break`, nightfall(palette)],
]);

describe("theme palettes", () => {
  it.each(palettes)("%s keeps text readable", (_name, palette) => {
    // Header, timer and footer sit on these surfaces.
    for (const surface of [palette.sky[0], palette.sky[1], palette.hills[3], palette.panel]) {
      expect(contrastRatio(palette.ink, surface)).toBeGreaterThanOrEqual(4.5);
      // --ink-2: secondary text, 80% ink.
      expect(
        contrastRatio(mix(surface, palette.ink, 0.8), surface),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(palette.onAccent, palette.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.accent, palette.panel)).toBeGreaterThanOrEqual(4.5);
  });

  it("follows the time of day only when asked to", () => {
    const at = (hour: number) => new Date(2026, 5, 1, hour);
    expect(resolveThemeId("fjord", at(8))).toBe("fjord");
    expect(resolveThemeId("auto", at(8))).toBe("morning");
    expect(resolveThemeId("auto", at(13))).toBe("forest");
    expect(resolveThemeId("auto", at(18))).toBe("dusk");
    expect(resolveThemeId("auto", at(23))).toBe("night");
    expect(resolveThemeId("auto", at(3))).toBe("night");
  });

  it("darkens breaks and falls back when there is no cover", () => {
    expect(resolvePalette("morning", "break", null).scheme).toBe("dark");
    expect(resolvePalette("morning", "work", null).scheme).toBe("light");
    expect(resolvePalette("cover", null, null)).toEqual(
      resolvePalette("dusk", null, null),
    );
  });

  it("writes the palette to the element", () => {
    const root = document.createElement("div");
    applyPalette(resolvePalette("morning", null, null), root);
    expect(root.dataset.scheme).toBe("light");
    expect(root.style.getPropertyValue("--panel")).toBe("#f7f8f5");
  });
});

describe("colour helpers", () => {
  it("survives a round trip through HSL", () => {
    for (const hex of ["#1b2440", "#ff0000", "#808080", "#f4c19c", "#000000"]) {
      expect(hslToHex(hexToHsl(hex))).toBe(hex);
    }
  });

  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});
