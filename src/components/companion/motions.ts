import type { CompanionMood, CompanionReaction } from "../../lib/companion";

/**
 * Short, one-off movements.
 *
 * PERF: nothing loops. Between two gestures the drawing is static, so the
 * companion costs a few hundred milliseconds of drawing every several seconds.
 */

type Part =
  | "tail"
  | "body"
  | "head"
  | "eyes"
  | "ear-left"
  | "ear-right"
  | "book"
  | "mug";

function move(
  svg: SVGSVGElement,
  part: Part | "all",
  transforms: string[],
  duration: number,
): void {
  const target =
    part === "all" ? svg : svg.querySelector(`[data-part="${part}"]`);
  target?.animate?.(
    transforms.map((transform) => ({ transform, easing: "ease-in-out" })),
    { duration },
  );
}

type Gesture = (svg: SVGSVGElement) => void;

const blink: Gesture = (svg) =>
  move(svg, "eyes", ["none", "scaleY(0.08)", "none"], 190);

const twitchEar: Gesture = (svg) =>
  move(
    svg,
    Math.random() < 0.5 ? "ear-left" : "ear-right",
    ["none", "rotate(9deg)", "none", "rotate(6deg)", "none"],
    460,
  );

const swishTail: Gesture = (svg) =>
  move(
    svg,
    "tail",
    ["none", "rotate(9deg)", "rotate(-7deg)", "rotate(6deg)", "none"],
    1_300,
  );

const tiltHead: Gesture = (svg) => {
  const angle = Math.random() < 0.5 ? 7 : -7;
  const tilted = `rotate(${angle}deg)`;
  move(svg, "head", ["none", tilted, tilted, tilted, "none"], 1_900);
};

const nod: Gesture = (svg) =>
  move(
    svg,
    "head",
    ["none", "translateY(2px)", "none", "translateY(2px)", "none"],
    1_150,
  );

const turnPage: Gesture = (svg) =>
  move(svg, "book", ["none", "translateY(-2px) rotate(-2deg)", "none"], 520);

const sip: Gesture = (svg) => {
  const raised = "translateY(-17px)";
  move(svg, "mug", ["none", raised, raised, raised, "none"], 2_300);
};

const breathe: Gesture = (svg) => {
  move(
    svg,
    "body",
    ["scale(1.05, 0.92)", "scale(1.07, 0.955)", "scale(1.05, 0.92)"],
    2_800,
  );
  move(
    svg,
    "head",
    [
      "translateY(8px) rotate(-4deg)",
      "translateY(5.5px) rotate(-3deg)",
      "translateY(8px) rotate(-4deg)",
    ],
    2_800,
  );
};

/** A gesture listed twice comes up twice as often. */
const GESTURES: Record<CompanionMood, Gesture[]> = {
  idle: [blink, blink, blink, twitchEar, swishTail, tiltHead],
  focus: [blink, blink, nod, nod, turnPage, twitchEar],
  rest: [sip, sip, swishTail, twitchEar, nod],
  asleep: [breathe],
};

export function playGesture(svg: SVGSVGElement, mood: CompanionMood): void {
  const gestures = GESTURES[mood];
  gestures[Math.floor(Math.random() * gestures.length)](svg);
}

export function playReaction(
  svg: SVGSVGElement,
  reaction: CompanionReaction,
): void {
  switch (reaction) {
    case "petted":
      move(svg, "all", ["none", "scale(1.07, 0.9)", "scale(0.98, 1.03)", "none"], 420);
      swishTail(svg);
      break;
    case "dizzy":
      move(
        svg,
        "head",
        ["none", "rotate(-9deg)", "rotate(9deg)", "rotate(-7deg)", "rotate(6deg)", "none"],
        1_900,
      );
      break;
    case "lifted":
      move(
        svg,
        "all",
        ["none", "rotate(-6deg)", "rotate(5deg)", "rotate(-4deg)", "rotate(4deg)", "none"],
        2_600,
      );
      break;
    case "landed":
      move(svg, "all", ["none", "scale(1.14, 0.78)", "scale(0.95, 1.07)", "none"], 440);
      break;
    case "cheer":
      move(
        svg,
        "all",
        [
          "scale(1.06, 0.9)",
          "translateY(-15%) scale(0.97, 1.04)",
          "scale(1.06, 0.9)",
          "translateY(-9%)",
          "scale(1.03, 0.96)",
          "none",
        ],
        980,
      );
      break;
  }
}
