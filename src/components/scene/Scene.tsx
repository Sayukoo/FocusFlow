import { memo, useEffect, useRef } from "react";
import {
  getLandscape,
  getSnow,
  LANDSCAPE_HEIGHT,
  LANDSCAPE_WIDTH,
} from "../../lib/landscape";
import type { Signal } from "../../lib/signal";
import { sunArcPath, sunPosition } from "../../lib/sunPath";
import type { TerrainKind } from "../../lib/themes";
import { getSessionProgress } from "../../lib/timer";
import type { TimerPhase, TimerSettings } from "../../types";

interface SceneProps {
  elapsed: Signal<number>;
  settings: TimerSettings;
  phase: TimerPhase | null;
  terrain: TerrainKind;
  /** Lets the mist drift along with the running clock. */
  drifting: boolean;
  /** Snow lies on the hills. */
  snowy?: boolean;
  /** The sun wears sunglasses. */
  shades?: boolean;
}

/** A larger change than this is a skip or a restart, not the passage of time. */
const JUMP_PROGRESS = 0.02;

/** One slow sweep there and back. */
const MIST_PERIOD_SECONDS = 240;
/** How far the mist drifts, in percent of its own width. */
const MIST_REACH = 8.5;

const ARC_PATH = sunArcPath();
const LAYERS = [1, 2, 3, 4] as const;

const STARS: Array<[x: number, y: number, size: number, opacity: number]> = [
  [6, 14, 1.4, 0.7], [11, 32, 1, 0.45], [15, 8, 1, 0.5], [19, 22, 1.8, 0.8],
  [24, 39, 1, 0.35], [27, 12, 1.2, 0.6], [33, 6, 1, 0.45], [36, 26, 1, 0.4],
  [41, 15, 1.6, 0.7], [46, 5, 1, 0.5], [52, 11, 1.2, 0.6], [57, 28, 1, 0.35],
  [61, 7, 1.8, 0.75], [66, 18, 1, 0.5], [70, 34, 1.2, 0.4], [74, 10, 1, 0.55],
  [78, 24, 1.6, 0.7], [83, 6, 1, 0.5], [86, 37, 1, 0.35], [89, 17, 1.4, 0.65],
  [94, 27, 1, 0.45], [97, 9, 1.2, 0.6],
];

/**
 * The background doubles as the progress indicator: the sun (the moon during a
 * break) travels along its arc as the phase passes.
 *
 * PERF: everything is static vector art. The sun and the mist move once per
 * second, as transforms written straight to the elements. A step is so small
 * that it reads as continuous, and between steps nothing is composited, unlike
 * with a CSS animation, which would redraw the window on every frame.
 */
export const Scene = memo(function Scene({
  elapsed,
  settings,
  phase,
  terrain,
  drifting,
  snowy = false,
  shades = false,
}: SceneProps) {
  const sunRef = useRef<HTMLDivElement | null>(null);
  const mistRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let lastProgress: number | null = null;
    const place = () => {
      const sun = sunRef.current;
      if (!sun) return;
      const progress = getSessionProgress(elapsed.get(), settings);
      const jumped =
        lastProgress !== null &&
        Math.abs(progress - lastProgress) > JUMP_PROGRESS;
      sun.classList.toggle("is-gliding", jumped);
      lastProgress = progress;
      const { x, y } = sunPosition(progress);
      // Relative to `.scene-sky`, which is not always the whole window.
      sun.style.transform = `translate3d(${x.toFixed(3)}cqw, ${y.toFixed(3)}cqh, 0)`;
    };
    place();
    return elapsed.subscribe(place);
  }, [elapsed, settings]);

  useEffect(() => {
    const place = () => {
      const angle = (elapsed.get() / MIST_PERIOD_SECONDS) * Math.PI * 2;
      const x = drifting ? MIST_REACH * Math.sin(angle) : 0;
      mistRef.current!.style.transform = `translate3d(${x.toFixed(2)}%, 0, 0)`;
    };
    place();
    return drifting ? elapsed.subscribe(place) : undefined;
  }, [drifting, elapsed]);

  const { paths } = getLandscape(terrain);
  const snow = snowy ? getSnow(terrain) : null;

  return (
    <div
      className={`scene ${phase === "break" ? "is-break" : ""}`}
      aria-hidden="true"
    >
      <svg className="scene-stars" preserveAspectRatio="none">
        {STARS.map(([x, y, size, opacity]) => (
          <circle
            key={`${x}-${y}`}
            cx={`${x}%`}
            cy={`${y}%`}
            r={size}
            opacity={opacity}
          />
        ))}
      </svg>
      <div className="scene-sky">
        <svg
          className="scene-arc"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <path d={ARC_PATH} vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="scene-sun" ref={sunRef}>
          <span className="scene-sun-glow" />
          <span className="scene-sun-disc">
            {shades ? (
              <svg className="sun-shades" viewBox="0 0 60 26">
                <path d="M4 3H56V11Q56 24 44.500 24T33 11Q30 7 27 11Q27 24 15.500 24T4 11Z" />
              </svg>
            ) : null}
          </span>
        </div>
      </div>
      <svg
        className="scene-land"
        viewBox={`0 0 ${LANDSCAPE_WIDTH} ${LANDSCAPE_HEIGHT}`}
        preserveAspectRatio="xMidYMax slice"
      >
        <defs>
          {LAYERS.map((layer) => (
            <linearGradient
              key={layer}
              id={`scene-hill-${layer}`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1={60 + layer * 72}
              y2={LANDSCAPE_HEIGHT}
            >
              <stop offset="0" className={`scene-hill-${layer}-top`} />
              <stop offset="1" className={`scene-hill-${layer}-foot`} />
            </linearGradient>
          ))}
        </defs>
        {LAYERS.map((layer) => (
          <g key={layer}>
            <path d={paths[layer - 1]} fill={`url(#scene-hill-${layer})`} />
            {snow ? <path d={snow[layer - 1]} className="scene-snow" /> : null}
          </g>
        ))}
      </svg>
      <div className="scene-mist" ref={mistRef} />
    </div>
  );
});
