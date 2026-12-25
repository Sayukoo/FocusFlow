import type { ReactElement } from "react";
import type { HatKind } from "../../types";

const SOFT_CAP =
  "M-19 1C-17-16-5-25 9-25C20-25 28-17 29-6C29.500-1.500 24.500-1 23.500-5C22.500-9 19.500-12 16-12C19-8 19.500-3 19 1Z";
const HEART = "M0 4C-9-2-6-9-1.500-7.500Q-.400-7 0-5.800Q.400-7 1.500-7.500C6-9 9-2 0 4Z";

const HATS: Record<HatKind, ReactElement> = {
  beanie: (
    <>
      <path className="pet-accent" d="M-20 0C-20-25 20-25 20 0Z" />
      <rect className="pet-light" x="-22" y="-5" width="44" height="9" rx="4.500" />
      <circle className="pet-light" cy="-20" r="5" />
    </>
  ),
  crown: (
    <>
      <path className="pet-gold" d="M-15 2L-18-14L-8.500-6.500L0-18L8.500-6.500L18-14L15 2Q0 5.500-15 2Z" />
      <circle className="pet-accent" cy="-3.500" r="2.600" />
    </>
  ),
  nightcap: (
    <>
      <path className="pet-accent" d={SOFT_CAP} />
      <path className="pet-page-line" d="M-8-15l1.500 1.500M0-19l1.500 1.500M8-17l1.500 1.500M-1-10l1.500 1.500M8-9l1.500 1.500" />
      <rect className="pet-light" x="-21" y="-4" width="42" height="8" rx="4" />
      <circle className="pet-light" cx="26.500" cy="-4" r="4.600" />
    </>
  ),
  santa: (
    <>
      <path className="pet-red" d={SOFT_CAP} />
      <rect className="pet-snow" x="-22" y="-5" width="44" height="9.500" rx="4.750" />
      <circle className="pet-snow" cx="26.500" cy="-3.500" r="5.400" />
    </>
  ),
  party: (
    <g transform="rotate(8)">
      <path className="pet-accent" d="M-12 2L0-27L12 2Q0 6-12 2Z" />
      <path className="pet-page-line" d="M-8.500-6.500Q0-3.500 6.500-10.500M-4.500-16Q0-14 3.500-18.500" />
      <circle className="pet-gold" cy="-28" r="4.200" />
    </g>
  ),
  witch: (
    <g transform="rotate(-6)">
      <path className="pet-night" d="M-13 0L-3-27Q1-31 7-27L4.500-22L13 0Z" />
      <path className="pet-accent" d="M-11.700-3.500L-10-8H10.100L11.700-3.500Z" />
      <ellipse className="pet-night" cy="1" rx="25" ry="4.800" />
    </g>
  ),
  hearts: (
    <>
      <path className="pet-accent-line pet-accent-line--thin" d="M-15 1Q0-9 15 1M-8-4L-11-13M8-4L11-13" />
      <path className="pet-red" transform="translate(-12 -17) rotate(-12) scale(1.150)" d={HEART} />
      <path className="pet-red" transform="translate(12 -17) rotate(12) scale(1.150)" d={HEART} />
    </>
  ),
  flower: (
    <g transform="translate(-15 -1)">
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          className="pet-snow"
          cy="-5.600"
          rx="3.800"
          ry="5"
          transform={`rotate(${angle})`}
        />
      ))}
      <circle className="pet-gold" r="3.200" />
    </g>
  ),
  "bunny-ears": (
    <>
      <path className="pet-accent-line pet-accent-line--thin" d="M-17 2Q0-8 17 2" />
      <path className="pet-snow" d="M-10-3C-16-13-16-27-11.500-31C-6.500-32-4-17-5-4.500ZM10-3C16-13 16-27 11.500-31C6.500-32 4-17 5-4.500Z" />
      <path className="pet-blush pet-blush--strong" d="M-9.500-8C-12.500-15-12.700-23-10.800-26C-8.500-24-7.300-15-7.200-8.500ZM9.500-8C12.500-15 12.700-23 10.800-26C8.500-24 7.300-15 7.200-8.500Z" />
    </>
  ),
  doughnut: (
    <>
      <ellipse className="pet-bun" cy="-7" rx="16.500" ry="10" />
      <path className="pet-glaze" d="M-15.600-9.500C-14-20 14-20 15.600-9.500C14-6 11.500-9 9-6.500C6.500-4 4.500-8.500 1.500-6C-1.500-3.500-3.500-8-6.500-6.500C-10-5-13-6.500-15.600-9.500Z" />
      <path className="pet-page-line" d="M-7-12.500l2-1.500M1-14.500l2.200 1M8-11l1.500-2" />
    </>
  ),
};

/** Drawn around (0, 0), the middle of the top of the head. */
export function Hat({ kind }: { kind: HatKind }): ReactElement {
  return <g data-part="hat">{HATS[kind]}</g>;
}
