import type { MiniSize, WindowCorner } from "../types";

/** What the window shows: everything, or one of the mini sizes. */
export type WindowView = "full" | MiniSize;

/** Part of the window that belongs to it; the rest lets clicks through. */
export interface WindowArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Everything the native side needs to place the mini window. */
export interface MiniLayout {
  width: number;
  height: number;
  /** Empty: the whole window. */
  areas: WindowArea[];
  corner: WindowCorner;
  /** Slide to the nearest corner when the window is dropped. */
  snap: boolean;
  /** Distance from the edges of the screen. */
  gap: number;
}

export const MINI_SIZES: Array<{ id: MiniSize; name: string }> = [
  { id: "large", name: "Duże" },
  { id: "small", name: "Małe" },
  { id: "pill", name: "Pigułka" },
];

/** Clockwise, so that "next corner" walks around the screen. */
export const WINDOW_CORNERS: Array<{ id: WindowCorner; name: string }> = [
  { id: "top-left", name: "Lewy górny róg" },
  { id: "top-right", name: "Prawy górny róg" },
  { id: "bottom-right", name: "Prawy dolny róg" },
  { id: "bottom-left", name: "Lewy dolny róg" },
];

const GAP = 12;
/** A pill pressed against the edges would not look like one. */
const PILL_GAP = 8;

const LARGE = { width: 360, height: 420 };
const SMALL = { width: 300, height: 136 };
export const PILL = { width: 196, height: 48 };
/** The companion sits on top of the pill, so the window is taller than it. */
export const PILL_SEAT = { x: 12, size: 44, overlap: 3 };

export function miniSizeBox(
  size: MiniSize,
  hasCompanion: boolean,
): { width: number; height: number } {
  if (size === "large") return LARGE;
  if (size === "small") return SMALL;
  if (!hasCompanion) return PILL;
  return {
    width: PILL.width,
    height: PILL.height + PILL_SEAT.size - PILL_SEAT.overlap,
  };
}

export function miniLayout(
  size: MiniSize,
  options: {
    hasCompanion: boolean;
    corner: WindowCorner;
    snap: boolean;
    gap: boolean;
  },
): MiniLayout {
  const box = miniSizeBox(size, options.hasCompanion);
  const pillTop = box.height - PILL.height;
  return {
    ...box,
    areas:
      size === "pill" && options.hasCompanion
        ? [
            { x: 0, y: pillTop, ...PILL },
            {
              x: PILL_SEAT.x,
              y: 0,
              width: PILL_SEAT.size,
              height: PILL_SEAT.size,
            },
          ]
        : [],
    corner: options.corner,
    snap: options.snap,
    gap: options.gap ? GAP : size === "pill" ? PILL_GAP : 0,
  };
}

/** One step down the list of sizes, or up with a negative step. */
export function stepSize(size: MiniSize, step: 1 | -1): MiniSize {
  const index = MINI_SIZES.findIndex(({ id }) => id === size) + step;
  return MINI_SIZES[Math.min(MINI_SIZES.length - 1, Math.max(0, index))].id;
}

/** Largest → smallest → largest again. */
export function cycleSize(size: MiniSize): MiniSize {
  const next = stepSize(size, 1);
  return next === size ? MINI_SIZES[0].id : next;
}

export function nextCorner(corner: WindowCorner): WindowCorner {
  const index = WINDOW_CORNERS.findIndex(({ id }) => id === corner);
  return WINDOW_CORNERS[(index + 1) % WINDOW_CORNERS.length].id;
}
