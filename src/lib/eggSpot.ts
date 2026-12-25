import { FOOTER_HEIGHT, type CompanionSpot } from "./companionSpot";
import type { HiddenEgg } from "./keepsakes";
import { ridgeHeight, type Spot } from "./landscape";
import type { WindowView } from "./miniWindow";
import type { TerrainKind } from "./themes";

/** Free ground on the left, as shares of the width. */
const FROM = 0.06;
const TO = 0.3;
const TO_IN_MINI = 0.66;
/** Half of the subtask list with some air, in pixels. */
const SESSION_REACH = 250;

/** Where the egg of the day lies; null where it would be in the way. */
export function eggSpot(
  egg: HiddenEgg,
  view: WindowView,
  terrain: TerrainKind,
  scene: { width: number; height: number },
  listShown: boolean,
  companion: CompanionSpot | null,
): Spot | null {
  if (view === "small" || view === "pill") return null;
  if (view === "large" && listShown) {
    // The list covers the hills, so the companion keeps the egg at its side.
    return (
      companion && {
        x: companion.x + companion.size * 0.38,
        bottom: companion.bottom - 8,
      }
    );
  }

  const to =
    view === "large"
      ? TO_IN_MINI
      : Math.max(FROM, Math.min(TO, 0.5 - SESSION_REACH / scene.width));
  const x = scene.width * (FROM + (to - FROM) * egg.position);
  const ground = (layer: number) =>
    // A nearer hill may rise in front of this one.
    Math.max(
      ridgeHeight(terrain, layer, scene, x),
      ridgeHeight(terrain, layer + 1, scene, x),
    );
  const footer = FOOTER_HEIGHT[view];
  const chosen = ground(egg.layer);
  return {
    x,
    bottom: Math.max(footer, chosen > footer ? chosen : ground(1)),
  };
}
