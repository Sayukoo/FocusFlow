import type { ThemeChoice, ThemeId, TimerPhase } from "../types";
import { contrastRatio, hexToHsl, hslToHex, mix } from "./color";
import type { CoverPalette } from "./coverPalette";

export type TerrainKind = "hills" | "pines" | "peaks";

export interface ThemePalette {
  scheme: "light" | "dark";
  /** Sky gradient, zenith → horizon. */
  sky: [string, string, string];
  /** Disc and glow: the sun, or the moon during a break. */
  sun: string;
  /** Terrain layers, farthest → nearest. */
  hills: [string, string, string, string];
  ink: string;
  accent: string;
  onAccent: string;
  /** Opaque surface of drawers, dialogs and popovers. */
  panel: string;
  stars?: boolean;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  terrain: TerrainKind;
  palette: ThemePalette;
}

const DUSK: ThemePalette = {
  scheme: "dark",
  sky: ["#1b2440", "#454a6b", "#9a6f70"],
  sun: "#ffd9b0",
  hills: ["#6f6580", "#4c4c6b", "#2f3654", "#191f38"],
  ink: "#fdf6ee",
  accent: "#f4c19c",
  onAccent: "#2b1c1c",
  panel: "#1d2440",
};

const FOREST: ThemePalette = {
  scheme: "dark",
  sky: ["#1a312e", "#34574e", "#6d8468"],
  sun: "#f3ecc4",
  hills: ["#4d6f60", "#345549", "#1f3a33", "#10231f"],
  ink: "#f4f7ec",
  accent: "#c9dc9c",
  onAccent: "#1a2a1c",
  panel: "#17302a",
};

const FJORD: ThemePalette = {
  scheme: "dark",
  sky: ["#10283a", "#295267", "#5d8288"],
  sun: "#eef4e6",
  hills: ["#4a7280", "#305767", "#1c3d4d", "#0d2431"],
  ink: "#f0f7f8",
  accent: "#a5dbd6",
  onAccent: "#0c2830",
  panel: "#122d3d",
};

const MORNING: ThemePalette = {
  scheme: "light",
  sky: ["#a9c9dc", "#d3e2e4", "#fbe8d3"],
  sun: "#fffaf0",
  hills: ["#bdd0d9", "#d0dee3", "#e2eaeb", "#f4f6f4"],
  ink: "#1d2f3a",
  accent: "#b4533a",
  onAccent: "#ffffff",
  panel: "#f7f8f5",
};

const NIGHT: ThemePalette = {
  scheme: "dark",
  sky: ["#070a13", "#0f1524", "#1f2a3d"],
  sun: "#e6e9f0",
  hills: ["#1b2435", "#141b2a", "#0d131f", "#070b13"],
  ink: "#eceff5",
  accent: "#b9c7e4",
  onAccent: "#0d1420",
  panel: "#0f1522",
  stars: true,
};

export const THEMES: ThemeDefinition[] = [
  { id: "dusk", name: "Zmierzch", terrain: "hills", palette: DUSK },
  { id: "forest", name: "Las", terrain: "pines", palette: FOREST },
  { id: "fjord", name: "Fiord", terrain: "peaks", palette: FJORD },
  { id: "morning", name: "Poranek", terrain: "hills", palette: MORNING },
  { id: "night", name: "Noc", terrain: "peaks", palette: NIGHT },
  { id: "cover", name: "Z okładki", terrain: "hills", palette: DUSK },
];

export const DEFAULT_THEME: ThemeId = "dusk";

const themesById = new Map(THEMES.map((theme) => [theme.id, theme]));

export function getTheme(id: ThemeId): ThemeDefinition {
  return themesById.get(id) ?? THEMES[0];
}

/** Resolves "auto" to the theme that matches the time of day. */
export function resolveThemeId(choice: ThemeChoice, now = new Date()): ThemeId {
  if (choice !== "auto") return choice;
  const hour = now.getHours();
  if (hour >= 5 && hour < 10) return "morning";
  if (hour >= 10 && hour < 17) return "forest";
  if (hour >= 17 && hour < 21) return "dusk";
  return "night";
}

/**
 * The same landscape after dark, used during breaks: everything sinks towards
 * night and the sun becomes a pale moon.
 */
export function nightfall(palette: ThemePalette): ThemePalette {
  const depth = palette.scheme === "light" ? 0.9 : 0.62;
  const sink = (color: string, target: string, amount = depth) =>
    mix(color, target, amount);
  return {
    scheme: "dark",
    sky: [
      sink(palette.sky[0], "#060a15"),
      sink(palette.sky[1], "#0e1628"),
      sink(palette.sky[2], "#26324a"),
    ],
    sun: "#eef0e8",
    hills: [
      sink(palette.hills[0], "#17203a"),
      sink(palette.hills[1], "#111930"),
      sink(palette.hills[2], "#0b1122"),
      sink(palette.hills[3], "#060a16"),
    ],
    ink: "#eef1f6",
    accent: palette.scheme === "light" ? "#f0c3a4" : palette.accent,
    onAccent: palette.scheme === "light" ? "#2b1c1c" : palette.onAccent,
    panel: sink(palette.panel, "#0e1628", palette.scheme === "light" ? 0.97 : 0.5),
    stars: true,
  };
}

/** Builds a readable dark palette from the dominant colours of a cover. */
export function paletteFromCover(cover: CoverPalette): ThemePalette {
  const base = hexToHsl(cover.primary);
  const glow = hexToHsl(cover.secondary);
  // Near-grey covers have a meaningless hue; keep them grey instead of tinting.
  const saturation = base.s < 0.08 ? 0.05 : Math.min(0.42, Math.max(0.18, base.s));
  const glowSaturation = glow.s < 0.08 ? 0.08 : Math.min(0.55, Math.max(0.3, glow.s));
  const tone = (l: number, s = saturation) => hslToHex({ h: base.h, s, l });
  const accent = hslToHex({ h: glow.h, s: Math.min(0.75, glowSaturation + 0.15), l: 0.8 });
  return {
    scheme: "dark",
    sky: [
      tone(0.14),
      tone(0.27),
      mix(tone(0.38), hslToHex({ h: glow.h, s: glowSaturation, l: 0.42 }), 0.6),
    ],
    sun: hslToHex({ h: glow.h, s: Math.min(0.8, glowSaturation + 0.2), l: 0.86 }),
    hills: [tone(0.34, saturation * 0.8), tone(0.25), tone(0.17), tone(0.1)],
    ink: "#faf8f4",
    accent,
    onAccent: tone(0.12),
    panel: tone(0.15, saturation * 0.85),
  };
}

export function resolvePalette(
  id: ThemeId,
  phase: TimerPhase | null,
  cover: CoverPalette | null,
): ThemePalette {
  const palette =
    id === "cover" && cover ? paletteFromCover(cover) : getTheme(id).palette;
  return phase === "break" ? nightfall(palette) : palette;
}

export interface CompanionTones {
  fur: string;
  soft: string;
  light: string;
}

/**
 * The companion is a silhouette cut from the landscape. On a dark horizon a
 * dark one would disappear, so there it turns paler than the hills instead.
 */
export function companionTones(palette: ThemePalette): CompanionTones {
  const [, behind, , front] = palette.hills;
  const light = "#fbf4e8";
  let fur =
    palette.scheme === "light"
      ? mix(palette.ink, palette.hills[0], 0.22)
      : mix(front, "#000000", 0.18);
  if (contrastRatio(fur, behind) < 1.7) fur = mix(behind, palette.ink, 0.34);
  return { fur, soft: mix(fur, light, 0.2), light };
}

export function themeVariables(palette: ThemePalette): Record<string, string> {
  const tones = companionTones(palette);
  return {
    "--sky-1": palette.sky[0],
    "--sky-2": palette.sky[1],
    "--sky-3": palette.sky[2],
    "--sun": palette.sun,
    "--hill-1": palette.hills[0],
    "--hill-2": palette.hills[1],
    "--hill-3": palette.hills[2],
    "--hill-4": palette.hills[3],
    "--ink": palette.ink,
    "--accent": palette.accent,
    "--on-accent": palette.onAccent,
    "--panel": palette.panel,
    "--pet": tones.fur,
    "--pet-soft": tones.soft,
    "--pet-light": tones.light,
    "--stars": palette.stars ? "1" : "0",
  };
}

/** Writes the palette to the document; everything else is plain CSS. */
export function applyPalette(
  palette: ThemePalette,
  root: HTMLElement = document.documentElement,
): void {
  for (const [name, value] of Object.entries(themeVariables(palette))) {
    root.style.setProperty(name, value);
  }
  root.dataset.scheme = palette.scheme;
}
