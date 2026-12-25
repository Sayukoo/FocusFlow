import { findHilltop, type Spot } from "./landscape";
import { PILL, PILL_SEAT, type WindowView } from "./miniWindow";
import type { TerrainKind } from "./themes";

interface Size {
  width: number;
  height: number;
}

/** Room taken by the controls at the bottom, in pixels. */
export const FOOTER_HEIGHT: Record<WindowView, number> = {
  full: 100,
  large: 88,
  small: 0,
  pill: 0,
};

/** A visible remote player (Spotify, SoundCloud) lying above the footer. */
export interface Perch {
  width: number;
  height: number;
  /** Distance from the right and bottom edges. */
  right: number;
  bottom: number;
}

export interface CompanionSpot extends Spot {
  size: number;
}

/** Any higher and its speech bubble would cover the clock of the mini window. */
const HIGHEST_IN_MINI = 104;

/** The nearest hill whose top is not covered by the controls. */
function groundBetween(
  terrain: TerrainKind,
  scene: Size,
  from: number,
  to: number,
  lowest: number,
): Spot {
  for (const layer of [2, 1, 0]) {
    const spot = findHilltop(terrain, layer, scene, from, to);
    if (spot.bottom >= lowest) return spot;
  }
  return { x: (from + to) / 2, bottom: lowest };
}

/** Where the companion stands (the middle of its feet) and how tall it is. */
export function companionSpot(
  view: WindowView,
  terrain: TerrainKind,
  scene: Size,
  perch: Perch | null,
): CompanionSpot {
  if (view === "pill") {
    return {
      x: PILL_SEAT.x + PILL_SEAT.size / 2,
      // The drawing leaves 3 % of its height below the feet.
      bottom: PILL.height - PILL_SEAT.overlap + PILL_SEAT.size * 0.03,
      size: PILL_SEAT.size,
    };
  }

  const { width, height } = scene;
  const lowest = FOOTER_HEIGHT[view];
  let spot: CompanionSpot;
  if (view === "small") {
    spot = {
      ...groundBetween(terrain, scene, width - 52, width - 44, 26),
      size: 62,
    };
  } else if (view === "large") {
    const ground = groundBetween(terrain, scene, width - 54, width - 44, lowest);
    spot = {
      x: ground.x,
      bottom: Math.min(ground.bottom, HIGHEST_IN_MINI),
      size: 74,
    };
  } else {
    const size = Math.round(
      Math.min(124, Math.max(80, Math.min(width, height) * 0.135)),
    );
    spot = {
      ...groundBetween(terrain, scene, width * 0.72, width * 0.9, lowest),
      size,
    };
  }

  if (!perch || view === "small") return spot;
  const right = width - perch.right;
  const margin = spot.size / 2 + 6;
  return {
    ...spot,
    x: Math.min(right - margin, Math.max(right - perch.width + margin, spot.x)),
    bottom: perch.bottom + perch.height,
  };
}
