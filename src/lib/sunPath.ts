/**
 * The sun crosses the sky once per phase: up from behind the hills on the left,
 * highest halfway through, down on the right.
 */
const START_ANGLE = 172;
const END_ANGLE = 8;
const CENTRE_X = 50;
const CENTRE_Y = 66;
const RADIUS_X = 45;
const RADIUS_Y = 51;

export interface SunPosition {
  /** Percent of the viewport width. */
  x: number;
  /** Percent of the viewport height. */
  y: number;
}

export function sunPosition(progress: number): SunPosition {
  const t = Math.min(1, Math.max(0, progress));
  const angle = ((START_ANGLE + (END_ANGLE - START_ANGLE) * t) * Math.PI) / 180;
  return {
    x: CENTRE_X + RADIUS_X * Math.cos(angle),
    y: CENTRE_Y - RADIUS_Y * Math.sin(angle),
  };
}

/** The whole route as an SVG path in a 100 × 100 box. */
export function sunArcPath(steps = 48): string {
  let path = "";
  for (let i = 0; i <= steps; i += 1) {
    const { x, y } = sunPosition(i / steps);
    path += `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return path;
}
