import type { ReactElement, Ref } from "react";
import type { CompanionMood } from "../../lib/companion";
import type { CompanionKind, CompanionOutfit, HatKind } from "../../types";
import { Hat } from "./Hat";

export type CompanionEyes = "open" | "down" | "closed" | "happy" | "wide" | "dizzy";

interface Anatomy {
  eyes: { y: number; left: number; right: number; size: number };
  /** Middle of the top of the head, where hats go. */
  crown: { y: number; hatScale: number };
  /** Ear cups of the headphones. */
  cups: { y: number; left: number; right: number; top: number };
  neck: number;
}

const ANATOMY: Record<CompanionKind, Anatomy> = {
  cat: {
    eyes: { y: 42, left: 39.5, right: 60.5, size: 1 },
    crown: { y: 21, hatScale: 0.82 },
    cups: { y: 43, left: 24, right: 76, top: 18 },
    neck: 62,
  },
  fox: {
    eyes: { y: 39, left: 39.5, right: 60.5, size: 0.95 },
    crown: { y: 21, hatScale: 0.82 },
    cups: { y: 38, left: 25, right: 75, top: 18 },
    neck: 63,
  },
  owl: {
    eyes: { y: 41, left: 38, right: 62, size: 1.55 },
    crown: { y: 17, hatScale: 0.8 },
    cups: { y: 42, left: 21, right: 79, top: 14 },
    neck: 63,
  },
  capybara: {
    eyes: { y: 35, left: 33.5, right: 66.5, size: 0.8 },
    crown: { y: 21, hatScale: 1 },
    cups: { y: 36, left: 23, right: 77, top: 18 },
    neck: 67,
  },
  bunny: {
    eyes: { y: 46, left: 40.5, right: 59.5, size: 1 },
    crown: { y: 29, hatScale: 0.72 },
    cups: { y: 47, left: 27, right: 73, top: 26 },
    neck: 65,
  },
};

interface CompanionFigureProps {
  kind: CompanionKind;
  mood: CompanionMood;
  eyes: CompanionEyes;
  outfit: CompanionOutfit;
  hat: HatKind | null;
  /** Receives the parts that the companion moves. */
  svgRef?: Ref<SVGSVGElement>;
}

/** The companion as a drawing on a 100 × 100 grid; it stands on y = 97. */
export function CompanionFigure({
  kind,
  mood,
  eyes,
  outfit,
  hat,
  svgRef,
}: CompanionFigureProps): ReactElement {
  const anatomy = ANATOMY[kind];
  const headwear: HatKind | null =
    hat ?? (outfit === "beanie" || outfit === "crown" ? outfit : null);
  const listening = mood === "focus";

  return (
    <svg
      ref={svgRef}
      className={`pet pet--${kind} is-${mood}`}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <g data-part="tail">{TAILS[kind]}</g>
      <g data-part="body">{BODIES[kind]}</g>
      <g data-part="head">
        {HEADS[kind]}
        <g data-part="eyes">
          <Eyes state={eyes} kind={kind} at={anatomy.eyes} />
        </g>
        {FACES[kind]}
        {outfit === "glasses" ? <Glasses at={anatomy.eyes} /> : null}
        {kind === "capybara" && !headwear ? <Mandarin /> : null}
        {listening ? <Headphones at={anatomy.cups} /> : null}
        {headwear ? (
          <g
            transform={`translate(50 ${anatomy.crown.y}) scale(${anatomy.crown.hatScale})`}
          >
            <Hat kind={headwear} />
          </g>
        ) : null}
      </g>
      {outfit === "scarf" ? <Scarf y={anatomy.neck} /> : null}
      {outfit === "bow" ? <Bow y={anatomy.neck} /> : null}
      {mood === "focus" ? <Book /> : null}
      {mood === "rest" ? <Mug /> : null}
    </svg>
  );
}

/* ---- Eyes ---------------------------------------------------------------- */

function Eyes({
  state,
  kind,
  at,
}: {
  state: CompanionEyes;
  kind: CompanionKind;
  at: Anatomy["eyes"];
}) {
  return [at.left, at.right].map((x) => (
    <g key={x} transform={`translate(${x} ${at.y}) scale(${at.size})`}>
      <Eye state={state} sleepy={kind === "capybara"} />
    </g>
  ));
}

function Eye({ state, sleepy }: { state: CompanionEyes; sleepy: boolean }) {
  switch (state) {
    case "closed":
      return <path className="pet-line" d="M-4.6-.6Q0 3.4 4.6-.6" />;
    case "happy":
      return <path className="pet-line" d="M-4.6 1.6Q0-4.4 4.6 1.6" />;
    case "dizzy":
      return <path className="pet-line" d="M-3.4-3.4l6.8 6.8M3.4-3.4l-6.8 6.8" />;
    case "wide":
      return (
        <>
          <circle className="pet-eye" r="6" />
          <circle className="pet-pupil" r="2" />
        </>
      );
    default: {
      // A capybara never opens its eyes more than halfway.
      const pupil = (
        <g data-part="pupil">
          <ellipse
            className="pet-pupil"
            cy={sleepy ? 1.4 : state === "down" ? 2 : 0}
            rx="2.1"
            ry={sleepy ? 2.3 : 2.9}
          />
        </g>
      );
      return sleepy ? (
        <>
          <path className="pet-eye" d="M-5.4-1.4H5.4A5.4 5.4 0 0 1-5.4-1.4Z" />
          {pupil}
        </>
      ) : (
        <>
          <ellipse className="pet-eye" rx="4.7" ry="5.4" />
          {pupil}
        </>
      );
    }
  }
}

/* ---- Animals ------------------------------------------------------------- */

const mirrored = (shape: ReactElement) => (
  <g transform="matrix(-1 0 0 1 100 0)">{shape}</g>
);

function Ears({ outer, inner }: { outer: string; inner: string }) {
  const ear = (
    <>
      <path className="pet-fur" d={outer} />
      <path className="pet-soft" d={inner} />
    </>
  );
  return (
    <>
      <g data-part="ear-left">{ear}</g>
      <g data-part="ear-right">{mirrored(ear)}</g>
    </>
  );
}

const Blush = ({ y, x = 32 }: { y: number; x?: number }) => (
  <>
    <ellipse className="pet-blush" cx={x} cy={y} rx="4.4" ry="2.8" />
    <ellipse className="pet-blush" cx={100 - x} cy={y} rx="4.4" ry="2.8" />
  </>
);

const TAILS: Record<CompanionKind, ReactElement | null> = {
  cat: (
    <path
      className="pet-fur-line"
      d="M70 91C85 95 95 86 93 74C91.8 67 85.5 66.5 84.6 71.6"
    />
  ),
  fox: (
    <>
      <path
        className="pet-fur"
        d="M66 96C87 101 100 89 97 72C95.4 62 88 55 81 57C83.6 68 79 76 66 80Z"
      />
      <path
        className="pet-light"
        d="M97 72C95.4 62 88 55 81 57C82 61.4 81.8 65.2 80.4 68.4C85 73 91.4 75 97.3 75.4C97.3 74.3 97.2 73.2 97 72Z"
      />
    </>
  ),
  owl: null,
  capybara: null,
  bunny: <circle className="pet-light" cx="77" cy="87" r="7.4" />,
};

const BODIES: Record<CompanionKind, ReactElement> = {
  cat: (
    <>
      <path
        className="pet-fur"
        d="M37 53C28 61 24 75 24 86C24 94 29 97 37 97H63C71 97 76 94 76 86C76 75 72 61 63 53Z"
      />
      <path className="pet-soft" d="M50 64C43 65 39.5 73 41 81C42.4 88 57.6 88 59 81C60.5 73 57 65 50 64Z" />
      <path className="pet-soft-line" d="M42 96.5V92M58 96.5V92" />
    </>
  ),
  fox: (
    <>
      <path
        className="pet-fur"
        d="M38 54C30 62 27 75 27 86C27 94 31 97 38 97H62C69 97 73 94 73 86C73 75 70 62 62 54Z"
      />
      <path
        className="pet-light"
        d="M50 60C41.6 62 39.4 72 43 80C45 84.4 48 87 50 89.6C52 87 55 84.4 57 80C60.6 72 58.4 62 50 60Z"
      />
      <path className="pet-soft-line" d="M42 96.5V92.5M58 96.5V92.5" />
    </>
  ),
  owl: (
    <>
      <path className="pet-accent" d="M37 95.6h11v1.8q0 1.6-1.6 1.6h-7.8Q37 99 37 97.400ZM52 95.600h11v1.800Q63 99 61.400 99h-7.800Q52 99 52 97.400Z" />
      <path
        className="pet-fur"
        d="M50 16C68 16 78.6 31 79.4 53C80.200 79 70 97 50 97C30 97 19.800 79 20.600 53C21.400 31 32 16 50 16Z"
      />
      <path className="pet-soft" d="M50 60C40 60 34.500 69 35.500 79C36.400 88 43 92.500 50 92.500C57 92.500 63.600 88 64.500 79C65.500 69 60 60 50 60Z" />
      <path
        className="pet-fur-line pet-fur-line--thin"
        d="M41.500 70q2.700 3 5.400 0M53.100 70q2.700 3 5.400 0M47.300 77q2.700 3 5.400 0M41.500 84q2.700 3 5.400 0M53.100 84q2.700 3 5.400 0"
      />
      <path className="pet-shade" d="M21.500 50C13.500 61 13.500 79 24.500 89.500C31 79 31 62 21.500 50ZM78.500 50C86.500 61 86.500 79 75.500 89.500C69 79 69 62 78.500 50Z" />
    </>
  ),
  capybara: (
    <>
      <path
        className="pet-fur"
        d="M31 57C22 63 18 75 18 86C18 94 23 97 31 97H69C77 97 82 94 82 86C82 75 78 63 69 57Z"
      />
      <path className="pet-soft-line" d="M36 96.500V91.500M64 96.500V91.500" />
    </>
  ),
  bunny: (
    <>
      <path
        className="pet-fur"
        d="M38 58C29 64 26 76 26 86C26 94 31 97 38 97H62C69 97 74 94 74 86C74 76 71 64 62 58Z"
      />
      <path className="pet-light" d="M50 67C43 68 40 75 41.400 82C42.800 88 57.200 88 58.600 82C60 75 57 68 50 67Z" />
      <path className="pet-shade" d="M29 97C24 97 23.500 90.500 30 90.500H37C43.500 90.500 43 97 38 97ZM71 97C76 97 76.500 90.500 70 90.500H63C56.500 90.500 57 97 62 97Z" />
    </>
  ),
};

const HEADS: Record<CompanionKind, ReactElement> = {
  cat: (
    <>
      <Ears
        outer="M26.500 38C24 27 24.200 14 26.600 7.600C27.700 4.900 30.300 5 32.300 7C37 11.800 42.600 17.600 46 23Z"
        inner="M30 28C29 21.500 29.200 16 30.200 12.600C33.800 16.200 37 19.600 39.600 23Z"
      />
      <path
        className="pet-fur"
        d="M50 20C65.500 20 76 29.200 76 41.500C76 54.500 64.500 62.500 50 62.500C35.500 62.500 24 54.500 24 41.500C24 29.200 34.500 20 50 20Z"
      />
    </>
  ),
  fox: (
    <>
      <Ears
        outer="M26 36C21 25 20.400 11.500 22.600 4.600C23.600 1.900 26.600 1.800 28.600 4.200C34 10.600 40.600 17 45 23Z"
        inner="M27.800 26C25.800 19.600 25.600 13.600 26.600 9.400C30.600 14 34.800 18.400 38 22Z"
      />
      <path
        className="pet-fur"
        d="M50 65C43 65 35 58 29.500 50.500C24.400 43.500 23.600 35.500 27 29.500C31 22.400 40 20 50 20C60 20 69 22.400 73 29.500C76.400 35.500 75.600 43.500 70.500 50.500C65 58 57 65 50 65Z"
      />
      <path
        className="pet-light"
        d="M50 65C43 65 35 58 29.500 50.500C27 47 25.500 43.300 25 39.800C34 40.500 44.500 46.500 50 54.500C55.500 46.500 66 40.500 75 39.800C74.500 43.300 73 47 70.500 50.500C65 58 57 65 50 65Z"
      />
    </>
  ),
  owl: (
    <>
      <g data-part="ear-left">
        <path className="pet-fur" d="M27 33C22.400 24.500 20.600 14.500 21.600 7.500C29.500 9.500 38 13.500 43 18.500Z" />
      </g>
      <g data-part="ear-right">
        {mirrored(<path className="pet-fur" d="M27 33C22.400 24.500 20.600 14.500 21.600 7.500C29.500 9.500 38 13.500 43 18.500Z" />)}
      </g>
      <circle className="pet-soft" cx="38" cy="41.500" r="13.800" />
      <circle className="pet-soft" cx="62" cy="41.500" r="13.800" />
    </>
  ),
  capybara: (
    <>
      <g data-part="ear-left">
        <ellipse className="pet-fur" cx="28" cy="21.500" rx="5.400" ry="6.600" transform="rotate(-24 28 21.500)" />
        <ellipse className="pet-soft" cx="28.400" cy="21.800" rx="2.600" ry="3.600" transform="rotate(-24 28.400 21.800)" />
      </g>
      <g data-part="ear-right">
        <ellipse className="pet-fur" cx="72" cy="21.500" rx="5.400" ry="6.600" transform="rotate(24 72 21.500)" />
        <ellipse className="pet-soft" cx="71.600" cy="21.800" rx="2.600" ry="3.600" transform="rotate(24 71.600 21.800)" />
      </g>
      <path
        className="pet-fur"
        d="M37 20H63C71 20 75.500 25 76 32.500L77 48C77.600 60.500 67 67 50 67C33 67 22.400 60.500 23 48L24 32.500C24.500 25 29 20 37 20Z"
      />
      <path
        className="pet-soft"
        d="M50 38.500C58.500 38.500 63.500 40 64.200 45L65 53C65.500 60 59 63 50 63C41 63 34.500 60 35 53L35.800 45C36.500 40 41.500 38.500 50 38.500Z"
      />
    </>
  ),
  bunny: (
    <>
      <g data-part="ear-left">
        <path className="pet-fur" d="M37.500 36C31.500 25 29.500 10 33 4C35.300.600 39.600 1.500 41.800 6.500C45 14 46.400 24 46 33Z" />
        <path className="pet-soft" d="M38.500 29C35.400 21 34.400 12.500 36 8.600C37.200 6.600 38.800 7.400 39.800 10C41.800 15.600 42.700 22 42.600 28Z" />
      </g>
      <g data-part="ear-right">
        <path className="pet-fur" d="M54 33C53.500 23.500 55 13 59.200 7.800C62.200 4.300 66.300 5 68.200 9C70 12.800 75.500 14.500 77.300 18.600C78.600 22 75.300 24.300 71.800 23C67.500 21.500 64.800 26 63 36Z" />
        <path className="pet-soft" d="M57.800 28C57.800 20 59.200 13.800 61.600 11.200C63.400 9.600 65 10.600 65.600 13C66.200 15.600 67 17 68.400 18C64 18.200 61.400 22 60.600 28Z" />
      </g>
      <path
        className="pet-fur"
        d="M50 28C64 28 73 36.500 73 47.500C73 59 63 66 50 66C37 66 27 59 27 47.500C27 36.500 36 28 50 28Z"
      />
    </>
  ),
};

const FACES: Record<CompanionKind, ReactElement> = {
  cat: (
    <>
      <Blush y={50.500} />
      <path className="pet-accent" d="M47.600 48.200Q50 47.200 52.400 48.200Q51.700 51 50 51.400Q48.300 51 47.600 48.200Z" />
      <path className="pet-line pet-line--thin" d="M45.600 53.200Q47.900 55.400 50 53Q52.100 55.400 54.400 53.200" />
      <path className="pet-soft-line" d="M28 47.500L16.500 45.500M28 52L17.500 54M72 47.500L83.500 45.500M72 52L82.500 54" />
    </>
  ),
  fox: (
    <>
      <ellipse className="pet-pupil" cx="50" cy="60.500" rx="3.800" ry="2.900" />
      <Blush y={49} x={35} />
    </>
  ),
  owl: <path className="pet-accent" d="M46 48.500Q50 46.400 54 48.500Q53 54.500 50 57Q47 54.500 46 48.500Z" />,
  capybara: (
    <>
      <path className="pet-fur-line pet-fur-line--thin" d="M43.500 46.500q1.700-2 3.400 0M53.100 46.500q1.700-2 3.400 0M50 50.500v3.500M44.500 56.500Q50 59.800 55.500 56.500" />
      <Blush y={47.500} x={29.500} />
    </>
  ),
  bunny: (
    <>
      <Blush y={54} x={33.500} />
      <path className="pet-accent" d="M47.600 51.800Q50 50.800 52.400 51.800Q51.700 54.600 50 55Q48.300 54.600 47.600 51.800Z" />
      <path className="pet-light" d="M48.300 57.200h3.400v2.600q0 1.200-1.700 1.200t-1.700-1.200Z" />
    </>
  ),
};

/* ---- Things -------------------------------------------------------------- */

const Mandarin = () => (
  <g data-part="mandarin">
    <circle className="pet-mandarin" cx="50" cy="13.500" r="7.600" />
    <path className="pet-leaf" d="M50.500 6.500C52 2.500 56.500 1.500 59 3.500C57.500 6.800 54 8 50.500 6.500Z" />
  </g>
);

function Headphones({ at }: { at: Anatomy["cups"] }) {
  // Height of the control points that puts the band's highest point at `top`.
  const control = (at.top - at.y * 0.25) / 0.75;
  return (
    <g data-part="headphones">
      <path
        className="pet-accent-line"
        d={`M${at.left} ${at.y}C${at.left} ${control} ${at.right} ${control} ${at.right} ${at.y}`}
      />
      <rect className="pet-accent" x={at.left - 5} y={at.y - 7} width="10" height="16" rx="5" />
      <rect className="pet-accent" x={at.right - 5} y={at.y - 7} width="10" height="16" rx="5" />
    </g>
  );
}

const Glasses = ({ at }: { at: Anatomy["eyes"] }) => (
  <g className="pet-frame">
    <circle cx={at.left} cy={at.y} r="8.600" />
    <circle cx={at.right} cy={at.y} r="8.600" />
    <path d={`M${at.left + 8.600} ${at.y - 1}Q50 ${at.y - 4} ${at.right - 8.600} ${at.y - 1}`} />
  </g>
);

const Scarf = ({ y }: { y: number }) => (
  <g transform={`translate(0 ${y})`}>
    <path className="pet-accent" d="M57 4L66 22Q62 25 57.500 24.500L50.500 6Z" />
    <path className="pet-accent" d="M30-6Q50 6 70-6Q74-1 71 3.500Q50 14 29 3.500Q26-1 30-6Z" />
    <path className="pet-fur-line pet-fur-line--thin" d="M58.500 16.500l5.600-2.400" />
  </g>
);

const Bow = ({ y }: { y: number }) => (
  <g transform={`translate(50 ${y + 2})`} className="pet-accent">
    <path d="M0 0L-11-6Q-13.500-6.500-13.500-4V4Q-13.500 6.500-11 6ZM0 0L11-6Q13.500-6.500 13.500-4V4Q13.500 6.500 11 6Z" />
    <circle className="pet-light" r="2.800" />
  </g>
);

const Book = () => (
  <g data-part="book">
    <path className="pet-accent" d="M28 77.500L50 82L72 77.500V94.500L50 99L28 94.500Z" />
    <path className="pet-light" d="M31 75.500Q42 75 50 79.500Q58 75 69 75.500V91.500Q58 91 50 95.500Q42 91 31 91.500Z" />
    <path className="pet-page-line" d="M50 80V95M35.500 80.500Q41 80.500 45.500 82.800M35.500 85Q41 85 45.500 87.300M64.500 80.500Q59 80.500 54.500 82.800M64.500 85Q59 85 54.500 87.300" />
    <ellipse className="pet-fur" cx="29" cy="87.500" rx="4.600" ry="5.400" />
    <ellipse className="pet-fur" cx="71" cy="87.500" rx="4.600" ry="5.400" />
  </g>
);

const Mug = () => (
  <g data-part="mug">
    <path className="pet-steam" d="M46 73.500q-2.400-3 0-6q2.400-3 0-6M54 73.500q-2.400-3 0-6q2.400-3 0-6" />
    <path className="pet-accent-line pet-accent-line--thin" d="M59 81.500q6.500-.500 6.500 4.500t-6.500 4.500" />
    <path className="pet-accent" d="M40.500 77.500H59.500V89Q59.500 95 53.500 95H46.500Q40.500 95 40.500 89Z" />
    <ellipse className="pet-fur" cx="39" cy="86.500" rx="4.400" ry="5.200" />
    <ellipse className="pet-fur" cx="61" cy="86.500" rx="4.400" ry="5.200" />
  </g>
);
