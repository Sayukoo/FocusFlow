import type { ParkedThought } from "../types";

const THOUGHTS_KEY = "focusflow.parked-thoughts";
export const MAX_THOUGHT_LENGTH = 200;
export const MAX_THOUGHTS = 50;

export function createThought(
  text: string,
  now = Date.now(),
): ParkedThought | null {
  const clean = text.trim().replace(/\s+/g, " ").slice(0, MAX_THOUGHT_LENGTH);
  if (!clean) return null;
  return {
    id: `thought-${now}-${Math.random().toString(36).slice(2, 8)}`,
    text: clean,
    createdAt: now,
  };
}

/** Newest first; the oldest entries fall off once the list is full. */
export function addThought(
  thoughts: readonly ParkedThought[],
  thought: ParkedThought,
): ParkedThought[] {
  return [thought, ...thoughts].slice(0, MAX_THOUGHTS);
}

export function normalizeThoughts(value: unknown): ParkedThought[] {
  if (!Array.isArray(value)) return [];
  const thoughts: ParkedThought[] = [];
  const usedIds = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { id, text, createdAt } = item as Partial<ParkedThought>;
    if (typeof id !== "string" || !id || usedIds.has(id)) continue;
    if (typeof text !== "string" || !text.trim()) continue;
    usedIds.add(id);
    thoughts.push({
      id,
      text: text.trim().slice(0, MAX_THOUGHT_LENGTH),
      createdAt:
        typeof createdAt === "number" && Number.isFinite(createdAt)
          ? createdAt
          : 0,
    });
    if (thoughts.length === MAX_THOUGHTS) break;
  }
  return thoughts;
}

export function loadThoughts(): ParkedThought[] {
  try {
    return normalizeThoughts(JSON.parse(localStorage.getItem(THOUGHTS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveThoughts(thoughts: readonly ParkedThought[]): void {
  try {
    localStorage.setItem(THOUGHTS_KEY, JSON.stringify(thoughts));
  } catch {
    // Private mode — the list still works until the window closes.
  }
}
