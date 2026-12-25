import { memo, useRef, useState } from "react";
import { useClock } from "../../hooks/useClock";
import { useSignalValue } from "../../hooks/useSignal";
import type { Signal } from "../../lib/signal";
import type { TimerKind, TimerPhase, TimerSettings } from "../../types";
import { Confetti } from "../ui/Confetti";
import { Icon } from "../ui/Icon";
import { ModeMenu } from "./ModeMenu";

const CONFETTI_TAP_COUNT = 15;

interface SessionClockProps {
  elapsed: Signal<number>;
  settings: TimerSettings;
  phase: TimerPhase | null;
  onSelectMode: (kind: TimerKind) => void;
  onOpenSettings: () => void;
  onRestartPhase?: () => void;
  onSkipPhase?: () => void;
}

/**
 * Phase line and countdown.
 *
 * PERF: the only part of the main screen that renders every second.
 */
export const SessionClock = memo(function SessionClock({
  elapsed,
  settings,
  phase,
  onSelectMode,
  onOpenSettings,
  onRestartPhase,
  onSkipPhase,
}: SessionClockProps) {
  const { label, phaseName, status } = useClock(elapsed, settings, phase);
  const started = useSignalValue(elapsed, (seconds) => seconds > 0);

  const tapCountRef = useRef(0);
  const [burst, setBurst] = useState(0);
  const handleTap = () => {
    tapCountRef.current += 1;
    if (tapCountRef.current < CONFETTI_TAP_COUNT) return;
    tapCountRef.current = 0;
    setBurst((current) => current + 1);
  };

  // Longer labels ("12:05:30") need smaller digits to stay on one line.
  const isLong = label.length > 5;

  return (
    <div className="session-clock">
      <Confetti burst={burst} />
      <div className="phase-line">
        {onRestartPhase ? (
          <button
            type="button"
            className="icon-btn icon-btn--small"
            aria-label="Zacznij ten etap od nowa"
            data-tip="Zacznij od nowa"
            disabled={!started}
            onClick={onRestartPhase}
          >
            <Icon name="restart" size={14} />
          </button>
        ) : null}
        <ModeMenu
          status={status}
          settings={settings}
          onSelect={onSelectMode}
          onOpenSettings={onOpenSettings}
        />
        {onSkipPhase ? (
          <button
            type="button"
            className="icon-btn icon-btn--small"
            aria-label={
              phase === "break" ? "Zakończ przerwę" : "Przejdź do przerwy"
            }
            data-tip={phase === "break" ? "Zakończ przerwę" : "Przejdź do przerwy"}
            disabled={settings.kind !== "intervals"}
            onClick={onSkipPhase}
          >
            <Icon name="skip" size={14} />
          </button>
        ) : null}
      </div>
      <div
        className={isLong ? "timer-display is-long" : "timer-display"}
        role="timer"
        aria-label={`${phaseName}: ${label}`}
        onClick={handleTap}
      >
        {label}
      </div>
    </div>
  );
});
