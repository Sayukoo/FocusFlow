import type { ReactElement } from "react";
import type { EggId } from "../../lib/keepsakes";

const EGG = "M20 2C30 2 38 17 38 30A18 18 0 0 1 2 30C2 17 10 2 20 2Z";
const HEART = "M0 4C-7-1-5-7-1.500-6Q-.400-5.500 0-4.500Q.400-5.500 1.500-6C5-7 7-1 0 4Z";
const STAR = "M0-5L1.500-1.600L5-1.300L2.300 1L3.200 4.600L0 2.700L-3.200 4.600L-2.300 1L-5-1.300L-1.500-1.600Z";

type Point = [x: number, y: number];

const at = (points: Point[], draw: (key: string) => ReactElement) =>
  points.map(([x, y]) => (
    <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
      {draw(`${x} ${y}`)}
    </g>
  ));

const SCATTER: Point[] = [[20, 9], [10, 20], [29, 19], [20, 28], [8, 34], [32, 33], [20, 43]];

const DESIGNS: Record<EggId, { base: string; pattern: ReactElement }> = {
  dots: {
    base: "#f9e0cf",
    pattern: <g fill="#e07a5f">{at(SCATTER, () => <circle r="3.400" />)}</g>,
  },
  stripes: {
    base: "#d6ece5",
    pattern: <path stroke="#4f9d8f" strokeWidth="4.500" d="M0 14H40M0 27H40M0 40H40" />,
  },
  zigzag: {
    base: "#fbe8ad",
    pattern: (
      <path
        fill="none"
        stroke="#e08e45"
        strokeWidth="3.600"
        d="M0 18L5 12L10 18L15 12L20 18L25 12L30 18L35 12L40 18M0 34L5 28L10 34L15 28L20 34L25 28L30 34L35 28L40 34"
      />
    ),
  },
  waves: {
    base: "#c9e4f3",
    pattern: (
      <path
        fill="none"
        stroke="#3f7fa8"
        strokeWidth="3.400"
        d="M-2 15Q3 10 8 15T18 15T28 15T38 15T48 15M-2 27Q3 22 8 27T18 27T28 27T38 27T48 27M-2 39Q3 34 8 39T18 39T28 39T38 39T48 39"
      />
    ),
  },
  flowers: {
    base: "#f8d8e5",
    pattern: (
      <>
        {at([[20, 13], [10, 30], [29, 33]], () => (
          <>
            {[0, 72, 144, 216, 288].map((angle) => (
              <circle key={angle} cy="-4" r="2.700" fill="#c7507a" transform={`rotate(${angle})`} />
            ))}
            <circle r="2.200" fill="#f7d774" />
          </>
        ))}
      </>
    ),
  },
  checks: {
    base: "#f5f0e4",
    pattern: (
      <path stroke="#b5535b" strokeWidth="3" opacity=".8" d="M10 0V50M20 0V50M30 0V50M0 14H40M0 25H40M0 36H40" />
    ),
  },
  hearts: {
    base: "#fde2e0",
    pattern: <g fill="#d9534f">{at(SCATTER, () => <path d={HEART} />)}</g>,
  },
  moon: {
    base: "#303b68",
    pattern: (
      <g fill="#f6e7b4">
        <path d="M24 17A9 9 0 1 0 28 31A11 11 0 0 1 24 17Z" />
        {at([[10, 14], [31, 14], [9, 38], [27, 41]], () => <circle r="1.300" />)}
      </g>
    ),
  },
  spiral: {
    base: "#e6d9f5",
    pattern: (
      <path
        fill="none"
        stroke="#7d5ba6"
        strokeWidth="3.200"
        strokeLinecap="round"
        d="M20 27A3 3 0 0 1 23 30A6 6 0 0 1 11 30A9.500 9.500 0 0 1 30 30A13 13 0 0 1 4 30A16.500 16.500 0 0 1 37 28"
      />
    ),
  },
  stars: {
    base: "#4a5da0",
    pattern: <g fill="#ffe08a">{at(SCATTER, () => <path d={STAR} />)}</g>,
  },
  rainbow: {
    base: "#f08a8a",
    pattern: (
      <>
        <path fill="#f5b26b" d="M0 13H40V50H0Z" />
        <path fill="#f3dc7c" d="M0 21H40V50H0Z" />
        <path fill="#8fca9a" d="M0 29H40V50H0Z" />
        <path fill="#86b6e6" d="M0 37H40V50H0Z" />
      </>
    ),
  },
  gold: {
    base: "#f0bf4c",
    pattern: (
      <>
        <path fill="#d99a2b" d="M0 38Q20 30 40 38V50H0Z" />
        {at([[20, 21]], () => <path fill="#fff3c9" transform="scale(1.900)" d={STAR} />)}
      </>
    ),
  },
};

/** A painted egg on a 40 × 50 grid. */
export function EggFigure({ id }: { id: EggId }): ReactElement {
  const { base, pattern } = DESIGNS[id];
  return (
    <svg className="egg" viewBox="0 0 40 50" aria-hidden="true">
      <clipPath id={`egg-${id}`}>
        <path d={EGG} />
      </clipPath>
      <g clipPath={`url(#egg-${id})`}>
        <path d={EGG} fill={base} />
        {pattern}
        <ellipse cx="13" cy="15" rx="4" ry="7" fill="#fff" opacity=".35" transform="rotate(22 13 15)" />
      </g>
    </svg>
  );
}
