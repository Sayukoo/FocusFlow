import type { Signal } from "../lib/signal";
import { describePhase, formatSessionLabel, getIntervalPhase } from "../lib/timer";
import type { TimerPhase, TimerSettings } from "../types";
import { useSignalValue } from "./useSignal";

/** What the clock shows. Renders its component once per second. */
export function useClock(
  elapsed: Signal<number>,
  settings: TimerSettings,
  phase: TimerPhase | null,
): { label: string; phaseName: string; status: string } {
  const label = useSignalValue(elapsed, (seconds) =>
    formatSessionLabel(seconds, settings),
  );
  const round = useSignalValue(elapsed, (seconds) =>
    settings.kind === "intervals"
      ? getIntervalPhase(seconds * 1000, settings).cycleIndex + 1
      : 0,
  );
  const phaseName = describePhase(settings.kind, phase);
  return {
    label,
    phaseName,
    status: round > 0 ? `${phaseName} · runda ${round}` : phaseName,
  };
}
