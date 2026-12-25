import { memo, useEffect, useRef, useState } from "react";
import { useClock } from "../../hooks/useClock";
import type { Signal } from "../../lib/signal";
import { getSessionProgress } from "../../lib/timer";
import type { MiniSize, TimerPhase, TimerSettings } from "../../types";
import { Icon, type IconName } from "../ui/Icon";

/** The name of the new phase replaces the digits for this long. */
const FLASH_MS = 4_000;

interface MiniPlayerProps {
  size: Exclude<MiniSize, "large">;
  elapsed: Signal<number>;
  settings: TimerSettings;
  phase: TimerPhase | null;
  isPlaying: boolean;
  /** The goal, or what is playing. */
  note: string;
  onTogglePlay: () => void | Promise<void>;
  onNext: () => void | Promise<void>;
  onPrevious: () => void | Promise<void>;
  onGrow: () => void;
  onShrink: () => void;
}

/**
 * The two smallest windows: a card with the clock and one line, and a pill with
 * just the clock. Controls appear under the pointer, or while nothing plays.
 */
export const MiniPlayer = memo(function MiniPlayer({
  size,
  elapsed,
  settings,
  phase,
  isPlaying,
  note,
  onTogglePlay,
  onNext,
  onPrevious,
  onGrow,
  onShrink,
}: MiniPlayerProps) {
  const { label, phaseName, status } = useClock(elapsed, settings, phase);
  const announced = usePhaseFlash(phase) && size === "pill";

  const clock = (
    <div
      className={[
        "mini-clock",
        announced ? "is-name" : label.length > 5 ? "is-long" : "",
      ].join(" ")}
      role="timer"
      aria-label={`${phaseName}: ${label}`}
      onDoubleClick={onGrow}
    >
      {announced ? phaseName : label}
    </div>
  );
  const play = (
    <MiniButton
      icon={isPlaying ? "pause" : "play"}
      label={isPlaying ? "Pause" : "Play"}
      tip={isPlaying ? "Pauza" : "Start"}
      className="mini-play"
      onClick={() => void onTogglePlay()}
    />
  );
  const next = (
    <MiniButton icon="next" label="Next" tip="Następny utwór" onClick={() => void onNext()} />
  );
  const grow = (
    <MiniButton icon="larger" label="Powiększ okienko" tip="Powiększ" onClick={onGrow} />
  );

  if (size === "pill") {
    return (
      <main className={phase === "break" ? "mini-pill is-break" : "mini-pill"}>
        <PillLight elapsed={elapsed} settings={settings} />
        {play}
        {clock}
        <div className="mini-controls">
          {next}
          {grow}
        </div>
      </main>
    );
  }

  return (
    <main className="mini-card">
      <p className="mini-status">{status}</p>
      {clock}
      <div className="mini-line">
        <p className="mini-note">{note}</p>
        <div className="mini-controls">
          <MiniButton
            icon="previous"
            label="Previous"
            tip="Poprzedni utwór"
            onClick={() => void onPrevious()}
          />
          {play}
          {next}
        </div>
      </div>
      <div className="mini-sizes">
        <MiniButton icon="smaller" label="Zmniejsz okienko" tip="Zmniejsz" onClick={onShrink} />
        {grow}
      </div>
    </main>
  );
});

function MiniButton({
  icon,
  label,
  tip,
  className = "",
  onClick,
}: {
  icon: IconName;
  label: string;
  tip: string;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${className}`.trim()}
      aria-label={label}
      // A system tooltip: it may reach outside such a small window.
      title={tip}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

/** The pill itself is the progress bar: light fills it from the left. */
function PillLight({
  elapsed,
  settings,
}: {
  elapsed: Signal<number>;
  settings: TimerSettings;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const place = () => {
      const progress = getSessionProgress(elapsed.get(), settings);
      ref.current!.style.transform = `translateX(${((progress - 1) * 100).toFixed(2)}%)`;
    };
    place();
    return elapsed.subscribe(place);
  }, [elapsed, settings]);
  return <span className="pill-light" ref={ref} />;
}

/** True for a moment after every change of phase. */
function usePhaseFlash(phase: TimerPhase | null): boolean {
  const [flashing, setFlashing] = useState(false);
  const lastPhase = useRef(phase);
  useEffect(() => {
    if (phase === lastPhase.current) return;
    lastPhase.current = phase;
    setFlashing(true);
    const timer = window.setTimeout(() => setFlashing(false), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);
  return flashing;
}
