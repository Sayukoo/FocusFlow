import type { TerrainKind } from "./themes";

export const LANDSCAPE_WIDTH = 1600;
export const LANDSCAPE_HEIGHT = 520;

/** Deterministic pseudo-random numbers, so a landscape never changes shape. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Height of a ridge line at `x`, measured from the top. */
type Ridge = (x: number) => number;

interface RidgeOptions {
  base: number;
  amplitude: number;
  /** Length of the longest wave. */
  wavelength: number;
}

/** Rounded hills: a few sine waves with unrelated phases. */
function smoothRidge(random: () => number, options: RidgeOptions): Ridge {
  const waves = [
    { size: 0.62, length: options.wavelength },
    { size: 0.28, length: options.wavelength * 0.47 },
    { size: 0.1, length: options.wavelength * 0.21 },
  ].map((wave) => ({ ...wave, phase: random() * Math.PI * 2 }));
  return (x) =>
    options.base +
    options.amplitude *
      waves.reduce(
        (sum, wave) =>
          sum +
          wave.size * Math.sin((x / wave.length) * Math.PI * 2 + wave.phase),
        0,
      );
}

/** Mountains: midpoint displacement gives broken, natural-looking edges. */
function brokenRidge(
  random: () => number,
  options: RidgeOptions & { roughness: number },
): Ridge {
  const segments = 128;
  const heights = new Float32Array(segments + 1);
  const anchors = Math.max(2, Math.round(LANDSCAPE_WIDTH / options.wavelength) * 2);
  const step = segments / anchors;
  for (let i = 0; i <= anchors; i += 1) {
    const isPeak = i % 2 === 1;
    heights[Math.round(i * step)] =
      options.base +
      (isPeak ? -1 : 0.7) * options.amplitude * (0.55 + 0.6 * random());
  }
  const displace = (from: number, to: number, spread: number) => {
    if (to - from < 2) return;
    const middle = Math.round((from + to) / 2);
    heights[middle] =
      (heights[from] + heights[to]) / 2 + (random() - 0.5) * spread;
    displace(from, middle, spread * options.roughness);
    displace(middle, to, spread * options.roughness);
  };
  for (let i = 0; i < anchors; i += 1) {
    displace(
      Math.round(i * step),
      Math.round((i + 1) * step),
      options.amplitude * 0.62,
    );
  }
  return (x) => {
    const position = (x / LANDSCAPE_WIDTH) * segments;
    const index = Math.min(segments - 1, Math.max(0, Math.floor(position)));
    const t = position - index;
    return heights[index] * (1 - t) + heights[index + 1] * t;
  };
}

function ridgePath(ridge: Ridge, step: number): string {
  let path = `M0 ${LANDSCAPE_HEIGHT}`;
  for (let x = 0; x <= LANDSCAPE_WIDTH; x += step) {
    path += `L${x} ${ridge(x).toFixed(1)}`;
  }
  return `${path}L${LANDSCAPE_WIDTH} ${LANDSCAPE_HEIGHT}Z`;
}

/** Snow on a ridge: deep on the tops, gone in the hollows. */
function snowPath(ridge: Ridge): string {
  const step = 10;
  const points: Array<[x: number, y: number]> = [];
  for (let x = 0; x <= LANDSCAPE_WIDTH; x += step) points.push([x, ridge(x)]);
  const heights = points.map(([, y]) => y);
  const top = Math.min(...heights);
  const relief = Math.max(...heights) - top;
  const depth = Math.min(54, Math.max(20, relief * 0.34));

  const upper = points.map(([x, y]) => `${x} ${y.toFixed(1)}`);
  const lower = points.map(([x, y]) => {
    const altitude = 1 - (y - top) / relief;
    const ripple = 0.8 + 0.2 * Math.sin(x / 19 + 2 * Math.sin(x / 67));
    return `${x} ${(y + depth * altitude ** 1.3 * ripple).toFixed(1)}`;
  });
  return `M${upper.join("L")}L${lower.reverse().join("L")}Z`;
}

function firPath(x: number, ground: number, height: number, lean: number): string {
  const tiers = height > 42 ? 5 : 4;
  const halfWidth = height * 0.2;
  const left: string[] = [];
  const right: string[] = [];
  for (let tier = 1; tier <= tiers; tier += 1) {
    const reach = (tier / tiers) ** 0.85;
    const y = ground - height * (1 - tier / (tiers + 0.35));
    const width = halfWidth * reach;
    const notchY = y - height * 0.035;
    right.push(
      `L${(x + width + lean * (1 - reach)).toFixed(1)} ${y.toFixed(1)}`,
      `L${(x + width * 0.45).toFixed(1)} ${notchY.toFixed(1)}`,
    );
    left.unshift(
      `L${(x - width * 0.45).toFixed(1)} ${notchY.toFixed(1)}`,
      `L${(x - width + lean * (1 - reach)).toFixed(1)} ${y.toFixed(1)}`,
    );
  }
  const trunk = Math.max(0.8, height * 0.025);
  return (
    `M${(x + lean).toFixed(1)} ${(ground - height).toFixed(1)}` +
    right.join("") +
    `L${(x + trunk).toFixed(1)} ${(ground + 8).toFixed(1)}` +
    `L${(x - trunk).toFixed(1)} ${(ground + 8).toFixed(1)}` +
    `${left.join("")}Z`
  );
}

function forestPath(
  random: () => number,
  ridge: Ridge,
  options: { spacing: number; minHeight: number; maxHeight: number; gaps: number },
): string {
  let path = "";
  const thinning = random() * 10;
  for (let x = -10; x < LANDSCAPE_WIDTH + 10; ) {
    // Clearings follow a slow wave, so trees gather in groups.
    const density = 0.5 + 0.5 * Math.sin(x / 130 + thinning);
    if (random() > options.gaps * (1 - density)) {
      const height =
        options.minHeight +
        (options.maxHeight - options.minHeight) *
          (0.25 + 0.75 * density) *
          random() ** 0.7;
      path += firPath(x, ridge(x) + 2, height, (random() - 0.5) * height * 0.05);
    }
    x += options.spacing * (0.55 + random() * 0.95);
  }
  return path;
}

/** Four terrain layers, farthest first: what to draw and where to stand. */
export interface Landscape {
  paths: string[];
  ridges: Ridge[];
}

function createLandscape(kind: TerrainKind): Landscape {
  if (kind === "peaks") {
    const random = createRandom(41);
    const ridges = [
      brokenRidge(random, { base: 178, amplitude: 118, wavelength: 520, roughness: 0.56 }),
      brokenRidge(random, { base: 268, amplitude: 88, wavelength: 420, roughness: 0.55 }),
      brokenRidge(random, { base: 356, amplitude: 58, wavelength: 560, roughness: 0.52 }),
      smoothRidge(random, { base: 446, amplitude: 26, wavelength: 1_250 }),
    ];
    return {
      ridges,
      paths: ridges.map((ridge, layer) => ridgePath(ridge, layer < 3 ? 12.5 : 20)),
    };
  }

  if (kind === "pines") {
    const random = createRandom(7);
    const ridges = [
      smoothRidge(random, { base: 178, amplitude: 52, wavelength: 980 }),
      smoothRidge(random, { base: 262, amplitude: 40, wavelength: 760 }),
      smoothRidge(random, { base: 356, amplitude: 34, wavelength: 1_080 }),
      smoothRidge(random, { base: 456, amplitude: 24, wavelength: 1_340 }),
    ];
    const [far, middle, near, front] = ridges;
    return {
      ridges,
      paths: [
        ridgePath(far, 16),
        ridgePath(middle, 16) +
          forestPath(random, middle, { spacing: 13, minHeight: 12, maxHeight: 30, gaps: 0.5 }),
        ridgePath(near, 16) +
          forestPath(random, near, { spacing: 22, minHeight: 24, maxHeight: 62, gaps: 0.85 }),
        ridgePath(front, 16) +
          forestPath(random, front, { spacing: 44, minHeight: 46, maxHeight: 128, gaps: 1.25 }),
      ],
    };
  }

  const random = createRandom(23);
  const ridges = [
    smoothRidge(random, { base: 172, amplitude: 62, wavelength: 900 }),
    smoothRidge(random, { base: 262, amplitude: 58, wavelength: 1_120 }),
    smoothRidge(random, { base: 350, amplitude: 52, wavelength: 860 }),
    smoothRidge(random, { base: 446, amplitude: 36, wavelength: 1_380 }),
  ];
  return { ridges, paths: ridges.map((ridge) => ridgePath(ridge, 16)) };
}

const cache = new Map<TerrainKind, Landscape>();
const snowCache = new Map<TerrainKind, string[]>();

export function getLandscape(kind: TerrainKind): Landscape {
  let landscape = cache.get(kind);
  if (!landscape) {
    landscape = createLandscape(kind);
    cache.set(kind, landscape);
  }
  return landscape;
}

/** Snow for every layer; only winter needs it, so it is drawn on request. */
export function getSnow(kind: TerrainKind): string[] {
  let snow = snowCache.get(kind);
  if (!snow) {
    snow = getLandscape(kind).ridges.map(snowPath);
    snowCache.set(kind, snow);
  }
  return snow;
}

/** Height of the terrain in the scene, as a fraction of it (see `.scene-land`). */
export const LAND_SHARE = 0.56;

interface SceneSize {
  width: number;
  height: number;
}

/**
 * Pixels from the bottom edge to a ridge line, `x` pixels from the left. The
 * terrain is drawn like `xMidYMax slice`: scaled to cover its box, centred, and
 * resting on the bottom edge.
 */
export function ridgeHeight(
  kind: TerrainKind,
  layer: number,
  scene: SceneSize,
  x: number,
): number {
  const scale = Math.max(
    scene.width / LANDSCAPE_WIDTH,
    (scene.height * LAND_SHARE) / LANDSCAPE_HEIGHT,
  );
  const offset = (scene.width - LANDSCAPE_WIDTH * scale) / 2;
  const ridge = getLandscape(kind).ridges[layer];
  return (LANDSCAPE_HEIGHT - ridge((x - offset) / scale)) * scale;
}

export interface Spot {
  /** Pixels from the left edge. */
  x: number;
  /** Pixels from the bottom edge. */
  bottom: number;
}

/** The highest point of a ridge between two horizontal positions. */
export function findHilltop(
  kind: TerrainKind,
  layer: number,
  scene: SceneSize,
  from: number,
  to: number,
): Spot {
  let best: Spot = { x: from, bottom: -Infinity };
  for (let x = from; x <= to; x += 4) {
    const bottom = ridgeHeight(kind, layer, scene, x);
    if (bottom > best.bottom) best = { x, bottom };
  }
  return best;
}
