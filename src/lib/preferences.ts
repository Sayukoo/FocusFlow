import type { AmbientLevels, AmbientSoundId, Preferences } from "../types";
import { AMBIENT_SOUND_IDS } from "./ambient";
import { COMPANIONS, OUTFITS } from "./companion";
import { MINI_SIZES, WINDOW_CORNERS } from "./miniWindow";
import { DEFAULT_THEME, THEMES } from "./themes";

const PREFERENCES_KEY = "focusflow.preferences";
const AMBIENT_KEY = "focusflow.ambient";

export const DEFAULT_PREFERENCES: Preferences = {
  theme: DEFAULT_THEME,
  backgroundMotion: true,
  dimWhenIdle: true,
  ambientFollowsMusic: true,
  miniSize: "large",
  miniCorner: "top-right",
  miniSnap: true,
  miniGap: false,
  miniOpacity: 1,
  autostart: true,
  companion: "cat",
  companionName: "",
  companionOutfit: "none",
  companionTalks: true,
  seasonal: true,
};

export const MIN_MINI_OPACITY = 0.3;
export const MAX_COMPANION_NAME = 24;

const idsOf = (items: Array<{ id: string }>) => items.map(({ id }) => id);

/** Allowed values of the preferences that are a choice from a list. */
const CHOICES = {
  theme: ["auto", ...idsOf(THEMES)],
  miniSize: idsOf(MINI_SIZES),
  miniCorner: idsOf(WINDOW_CORNERS),
  companion: ["none", ...idsOf(COMPANIONS)],
  companionOutfit: idsOf(OUTFITS),
} as const;

/** Keeps every field that makes sense and replaces the others. */
export function normalizePreferences(value: unknown): Preferences {
  const candidate =
    value && typeof value === "object"
      ? (value as Partial<Record<keyof Preferences, unknown>>)
      : {};
  const flag = (key: keyof Preferences) =>
    (typeof candidate[key] === "boolean"
      ? candidate[key]
      : DEFAULT_PREFERENCES[key]) as boolean;
  const choice = <K extends keyof typeof CHOICES>(key: K) =>
    ((CHOICES[key] as readonly unknown[]).includes(candidate[key])
      ? candidate[key]
      : DEFAULT_PREFERENCES[key]) as Preferences[K];
  const { miniOpacity, companionName } = candidate;
  return {
    theme: choice("theme"),
    backgroundMotion: flag("backgroundMotion"),
    dimWhenIdle: flag("dimWhenIdle"),
    ambientFollowsMusic: flag("ambientFollowsMusic"),
    miniSize: choice("miniSize"),
    miniCorner: choice("miniCorner"),
    miniSnap: flag("miniSnap"),
    miniGap: flag("miniGap"),
    miniOpacity:
      typeof miniOpacity === "number" && Number.isFinite(miniOpacity)
        ? Math.min(1, Math.max(MIN_MINI_OPACITY, miniOpacity))
        : DEFAULT_PREFERENCES.miniOpacity,
    autostart: flag("autostart"),
    companion: choice("companion"),
    companionName:
      typeof companionName === "string"
        ? companionName.slice(0, MAX_COMPANION_NAME)
        : DEFAULT_PREFERENCES.companionName,
    companionOutfit: choice("companionOutfit"),
    companionTalks: flag("companionTalks"),
    seasonal: flag("seasonal"),
  };
}

export const SILENT_AMBIENT: AmbientLevels = {
  rain: 0,
  waves: 0,
  wind: 0,
  fire: 0,
  brown: 0,
  purr: 0,
};

export function normalizeAmbientLevels(value: unknown): AmbientLevels {
  const candidate =
    value && typeof value === "object"
      ? (value as Partial<Record<AmbientSoundId, unknown>>)
      : {};
  const levels = { ...SILENT_AMBIENT };
  for (const id of AMBIENT_SOUND_IDS) {
    const level = candidate[id];
    if (typeof level === "number" && Number.isFinite(level)) {
      levels[id] = Math.min(1, Math.max(0, level));
    }
  }
  return levels;
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage — the choice still holds for this session.
  }
}

export function loadPreferences(): Preferences {
  return normalizePreferences(readJson(PREFERENCES_KEY));
}

export function savePreferences(preferences: Preferences): void {
  writeJson(PREFERENCES_KEY, preferences);
}

export function loadAmbientLevels(): AmbientLevels {
  return normalizeAmbientLevels(readJson(AMBIENT_KEY));
}

export function saveAmbientLevels(levels: AmbientLevels): void {
  writeJson(AMBIENT_KEY, levels);
}
