import { getLocalDateString } from "./analytics";

/** Painted eggs hidden in the landscape, in the order they turn up. */
export const EGGS = [
  { id: "dots", name: "W groszki" },
  { id: "stripes", name: "W paski" },
  { id: "zigzag", name: "W zygzak" },
  { id: "waves", name: "Morskie" },
  { id: "flowers", name: "W kwiaty" },
  { id: "checks", name: "W kratę" },
  { id: "hearts", name: "W serca" },
  { id: "moon", name: "Nocne" },
  { id: "spiral", name: "Zakręcone" },
  { id: "stars", name: "Gwiezdne" },
  { id: "rainbow", name: "Tęczowe" },
  { id: "gold", name: "Złote" },
] as const;

export type EggId = (typeof EGGS)[number]["id"];

/** Small finds that stay with the user. */
export interface Keepsakes {
  eggs: EggId[];
  /** Day of the last find; there is one egg a day. */
  lastEggDay: string | null;
  /** Shooting stars caught. */
  stars: number;
  /** Times the companion was petted. */
  pets: number;
}

export const NO_KEEPSAKES: Keepsakes = {
  eggs: [],
  lastEggDay: null,
  stars: 0,
  pets: 0,
};

const STORAGE_KEY = "focusflow.keepsakes";
const eggIds = new Set<string>(EGGS.map(({ id }) => id));

export function normalizeKeepsakes(value: unknown): Keepsakes {
  if (!value || typeof value !== "object") return NO_KEEPSAKES;
  const candidate = value as Partial<Record<keyof Keepsakes, unknown>>;
  const count = (raw: unknown) =>
    typeof raw === "number" && Number.isFinite(raw) && raw > 0
      ? Math.floor(raw)
      : 0;
  return {
    eggs: Array.isArray(candidate.eggs)
      ? [...new Set(candidate.eggs.filter((id): id is EggId => eggIds.has(id)))]
      : [],
    lastEggDay:
      typeof candidate.lastEggDay === "string" ? candidate.lastEggDay : null,
    stars: count(candidate.stars),
    pets: count(candidate.pets),
  };
}

export function loadKeepsakes(): Keepsakes {
  try {
    return normalizeKeepsakes(
      JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"),
    );
  } catch {
    return NO_KEEPSAKES;
  }
}

export function saveKeepsakes(keepsakes: Keepsakes): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keepsakes));
  } catch {
    // Private mode or full storage: the finds last for this session.
  }
}

export interface HiddenEgg {
  id: EggId;
  /** Terrain layer it lies on, as an index into the ridges. */
  layer: 1 | 2;
  /** Where along the free stretch of the ridge, 0–1. */
  position: number;
}

/** A small stable number for a day, so an egg stays where it was hidden. */
function hashDay(day: string): number {
  let hash = 7;
  for (const char of day) hash = (hash * 31 + char.charCodeAt(0)) % 100_003;
  return hash;
}

/** Today's egg, or null when it was found already or the set is complete. */
export function hiddenEgg(
  keepsakes: Keepsakes,
  day = getLocalDateString(),
): HiddenEgg | null {
  if (keepsakes.lastEggDay === day) return null;
  const next = EGGS.find(({ id }) => !keepsakes.eggs.includes(id));
  if (!next) return null;
  const hash = hashDay(day);
  return {
    id: next.id,
    layer: hash % 2 === 0 ? 1 : 2,
    position: ((hash >> 1) % 100) / 99,
  };
}

export function collectEgg(
  keepsakes: Keepsakes,
  day = getLocalDateString(),
): Keepsakes {
  const egg = hiddenEgg(keepsakes, day);
  if (!egg) return keepsakes;
  return { ...keepsakes, eggs: [...keepsakes.eggs, egg.id], lastEggDay: day };
}
