import type { CompanionKind, CompanionOutfit, TimerPhase } from "../types";

export interface CompanionDefinition {
  id: CompanionKind;
  name: string;
  /** Hidden until its first painted egg is found. */
  secret?: boolean;
}

export const COMPANIONS: CompanionDefinition[] = [
  { id: "cat", name: "Kot" },
  { id: "fox", name: "Lis" },
  { id: "owl", name: "Sowa" },
  { id: "capybara", name: "Kapibara" },
  { id: "bunny", name: "Królik", secret: true },
];

/** What it is doing: working along, having a break, waiting or asleep. */
export type CompanionMood = "focus" | "rest" | "idle" | "asleep";

/** A short answer to something that just happened. */
export type CompanionReaction = "petted" | "dizzy" | "lifted" | "landed" | "cheer";

export function companionMood(state: {
  isPlaying: boolean;
  phase: TimerPhase | null;
  drowsy: boolean;
}): CompanionMood {
  if (state.isPlaying) return state.phase === "break" ? "rest" : "focus";
  return state.drowsy ? "asleep" : "idle";
}

export interface OutfitDefinition {
  id: CompanionOutfit;
  name: string;
  /** Total hours of focus that unlock it. */
  hours: number;
}

export const OUTFITS: OutfitDefinition[] = [
  { id: "none", name: "Bez dodatków", hours: 0 },
  { id: "scarf", name: "Szalik", hours: 2 },
  { id: "glasses", name: "Okulary", hours: 5 },
  { id: "bow", name: "Muszka", hours: 15 },
  { id: "beanie", name: "Czapka", hours: 40 },
  { id: "crown", name: "Korona", hours: 100 },
];

export function isOutfitUnlocked(
  id: CompanionOutfit,
  totalFocusSeconds: number,
): boolean {
  const outfit = OUTFITS.find((candidate) => candidate.id === id);
  return outfit !== undefined && totalFocusSeconds >= outfit.hours * 3600;
}
