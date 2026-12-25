import { memo, useEffect, useMemo, useState, type CSSProperties } from "react";
import type { HiddenEgg } from "../../lib/keepsakes";
import type { Spot } from "../../lib/landscape";
import { Confetti } from "../ui/Confetti";
import { EggFigure } from "./EggFigure";

interface SurprisesProps {
  egg: HiddenEgg | null;
  eggSpot: Spot | null;
  onEgg: () => void;
  /** The sky shows stars, so one may fall. */
  starry: boolean;
  onStar: () => void;
  /** The first star of Christmas Eve. */
  firstStar: boolean;
  onFirstStar: () => void;
  /** Grows whenever it should snow for a while; 0 means never yet. */
  snowfall: number;
  /** Grows with every reason for confetti. */
  celebrations: number;
}

/** Things to find in the landscape. They lie between the scene and the UI. */
export const Surprises = memo(function Surprises({
  egg,
  eggSpot,
  onEgg,
  starry,
  onStar,
  firstStar,
  onFirstStar,
  snowfall,
  celebrations,
}: SurprisesProps) {
  return (
    <div className="surprises">
      {egg && eggSpot ? (
        <button
          type="button"
          className="hidden-egg"
          style={{ left: eggSpot.x, bottom: eggSpot.bottom }}
          aria-label="Ukryta pisanka"
          onClick={onEgg}
        >
          <EggFigure id={egg.id} />
        </button>
      ) : null}
      {firstStar ? (
        <button
          type="button"
          className="first-star"
          aria-label="Pierwsza gwiazdka"
          onClick={onFirstStar}
        />
      ) : null}
      {starry ? <ShootingStar onCatch={onStar} /> : null}
      {snowfall > 0 ? <Snowfall key={snowfall} /> : null}
      <Confetti burst={celebrations} />
    </div>
  );
});

const MIN_WAIT_MS = 100_000;
const MAX_WAIT_MS = 280_000;
const FLIGHT_MS = 2_400;

/** Crosses the sky every few minutes, and may be caught on the way. */
function ShootingStar({ onCatch }: { onCatch: () => void }) {
  const [flight, setFlight] = useState<CSSProperties | null>(null);

  useEffect(() => {
    if (flight) {
      const timer = window.setTimeout(() => setFlight(null), FLIGHT_MS);
      return () => window.clearTimeout(timer);
    }
    const wait = MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS);
    const timer = window.setTimeout(
      () =>
        setFlight({
          left: `${4 + Math.random() * 40}%`,
          top: `${3 + Math.random() * 14}%`,
          animationDuration: `${FLIGHT_MS}ms`,
        }),
      wait,
    );
    return () => window.clearTimeout(timer);
  }, [flight]);

  if (!flight) return null;
  return (
    <button
      type="button"
      className="shooting-star"
      style={flight}
      aria-label="Złap spadającą gwiazdę"
      // A moving target: pressing it is enough.
      onPointerDown={() => {
        setFlight(null);
        onCatch();
      }}
    />
  );
}

const FLAKES = 26;
const SNOWFALL_MS = 16_000;

function Snowfall() {
  const [falling, setFalling] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setFalling(false), SNOWFALL_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const flakes = useMemo(
    () =>
      Array.from({ length: FLAKES }, (_, index) => ({
        left: `${((index + Math.random()) / FLAKES) * 100}%`,
        "--size": `${(2 + Math.random() * 3.5).toFixed(1)}px`,
        "--drift": `${(Math.random() * 60 - 30).toFixed(0)}px`,
        animationDuration: `${(5 + Math.random() * 4).toFixed(1)}s`,
        animationDelay: `${(Math.random() * 6).toFixed(1)}s`,
      })),
    [],
  );
  if (!falling) return null;
  return (
    <div className="snowfall" aria-hidden="true">
      {flakes.map((style, index) => (
        <i key={index} style={style as CSSProperties} />
      ))}
    </div>
  );
}
