import { memo, useEffect, useRef, type CSSProperties } from "react";
import type { CompanionLife } from "../../hooks/useCompanion";
import { usePresence } from "../../hooks/usePresence";
import {
  COMPANIONS,
  type CompanionMood,
  type CompanionReaction,
} from "../../lib/companion";
import type { CompanionKind, CompanionOutfit, HatKind } from "../../types";
import { CompanionFigure, type CompanionEyes } from "./CompanionFigure";
import { playGesture, playReaction } from "./motions";

const MIN_REST_MS = 4_000;
const MAX_REST_MS = 11_000;
const BUBBLE_EXIT_MS = 180;
/** How far the pupils move, in units of the drawing. */
const LOOK = 1.7;
/** While reading it looks up only at a pointer this close, in pixels. */
const READING_ATTENTION = 130;

interface CompanionProps {
  kind: CompanionKind;
  name: string;
  outfit: CompanionOutfit;
  hat: HatKind | null;
  life: CompanionLife;
  /** Middle of its feet, in pixels from the left and bottom edges. */
  x: number;
  bottom: number;
  size: number;
  /** Small gestures now and then. */
  lively: boolean;
  /** There is room for a speech bubble. */
  talkative: boolean;
  /** The bubble opens to the right, away from the session. */
  speaksRight: boolean;
}

function eyesFor(
  mood: CompanionMood,
  reaction: CompanionReaction | null,
): CompanionEyes {
  switch (reaction) {
    case "lifted":
      return "wide";
    case "dizzy":
      return "dizzy";
    case null:
      break;
    default:
      return "happy";
  }
  switch (mood) {
    case "focus":
      return "down";
    case "rest":
      return "happy";
    case "asleep":
      return "closed";
    default:
      return "open";
  }
}

export const Companion = memo(function Companion({
  kind,
  name,
  outfit,
  hat,
  life,
  x,
  bottom,
  size,
  lively,
  talkative,
  speaksRight,
}: CompanionProps) {
  const { mood, reaction, beat, line, pet } = life;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const eyes = eyesFor(mood, reaction);

  useEffect(() => {
    if (!lively || reducedMotion()) return;
    let timer = 0;
    const wait = () => {
      timer = window.setTimeout(() => {
        if (svgRef.current && !document.hidden) playGesture(svgRef.current, mood);
        wait();
      }, MIN_REST_MS + Math.random() * (MAX_REST_MS - MIN_REST_MS));
    };
    wait();
    return () => window.clearTimeout(timer);
  }, [lively, mood]);

  useEffect(() => {
    if (reaction && svgRef.current && !reducedMotion()) {
      playReaction(svgRef.current, reaction);
    }
    // `beat` replays a reaction that comes twice in a row.
  }, [beat, reaction]);

  const watching = eyes === "open" || eyes === "down";
  useEffect(() => {
    if (!watching) return;
    let frame = 0;
    const look = (dx: number, dy: number) => {
      const style = svgRef.current?.style;
      style?.setProperty("--look-x", `${dx.toFixed(2)}px`);
      style?.setProperty("--look-y", `${dy.toFixed(2)}px`);
    };
    const handleMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svgRef.current?.getBoundingClientRect();
        if (!box) return;
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height * 0.4);
        const distance = Math.hypot(dx, dy) || 1;
        if (eyes === "down" && distance > READING_ATTENTION) look(0, 0);
        else look((dx / distance) * LOOK, (dy / distance) * LOOK);
      });
    };
    const handleLeave = () => {
      cancelAnimationFrame(frame);
      look(0, 0);
    };
    window.addEventListener("pointermove", handleMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", handleLeave);
    return () => {
      handleLeave();
      window.removeEventListener("pointermove", handleMove);
      document.documentElement.removeEventListener("pointerleave", handleLeave);
    };
  }, [eyes, watching]);

  const speciesName = COMPANIONS.find(({ id }) => id === kind)!.name;

  return (
    <div
      className={speaksRight ? "companion speaks-right" : "companion"}
      style={
        {
          left: x - size / 2,
          // The drawing leaves 3 % of its height below the feet.
          "--pet-bottom": `${bottom - size * 0.03}px`,
          "--pet-size": `${size}px`,
        } as CSSProperties
      }
    >
      <button
        type="button"
        className="companion-body"
        aria-label={`Pogłaszcz: ${name || speciesName}`}
        onClick={pet}
      >
        <CompanionFigure
          kind={kind}
          mood={mood}
          eyes={eyes}
          outfit={outfit}
          hat={hat}
          svgRef={svgRef}
        />
      </button>
      {mood === "asleep" && !reaction ? (
        <span className="pet-dream" aria-hidden="true">
          z<span>z</span>
        </span>
      ) : null}
      {reaction === "petted" ? (
        <span key={beat} className="pet-hearts" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      ) : null}
      <Bubble line={talkative ? line : null} />
    </div>
  );
});

/** What it says; decoration, so screen readers skip it. */
function Bubble({ line }: { line: string | null }) {
  const { mounted, closing } = usePresence(line !== null, BUBBLE_EXIT_MS);
  const lastLine = useRef(line);
  if (line !== null) lastLine.current = line;
  if (!mounted) return null;
  return (
    <p
      key={lastLine.current}
      ref={hugText}
      className={closing ? "pet-bubble is-closing" : "pet-bubble"}
      aria-hidden="true"
    >
      <span>{lastLine.current}</span>
    </p>
  );
}

/** Balanced lines leave the box wider than its text; closes it around them. */
function hugText(box: HTMLElement | null): void {
  const text = box?.querySelector("span");
  if (!box || !text?.offsetWidth) return;
  // One pixel more, because the measured width is rounded.
  box.style.width = `${text.offsetWidth + 1}px`;
}

function reducedMotion(): boolean {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}
