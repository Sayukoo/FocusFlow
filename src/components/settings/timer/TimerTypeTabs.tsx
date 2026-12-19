import type { TimerKind } from "../../../types";
import { TimerTab } from "./TimerTab";

interface TimerTypeTabsProps {
  kind: TimerKind;
  shouldReduceMotion: boolean;
  onChooseKind: (kind: TimerKind) => void;
}

export function TimerTypeTabs({
  kind,
  shouldReduceMotion,
  onChooseKind,
}: TimerTypeTabsProps) {
  return (
    /* A group of mode toggle buttons, NOT a tablist. There is no tabpanel,
       no `aria-controls` target, no roving tabindex and no arrow-key handling,
       so `role="tablist"`/`role="tab"` advertised a widget that does not exist
       and made screen readers announce the panels as missing. Toggle buttons
       with `aria-pressed` are fully specified — and match what the genre
       filter group in the library already does. */
    <div
      className="timer-tabs timer-tabs--primary"
      role="group"
      aria-label="Timer type"
    >
      <TimerTab
        active={kind === "intervals"}
        icon="intervals"
        label="Interwały"
        ariaLabel="Intervals"
        reducedMotion={shouldReduceMotion}
        onClick={() => onChooseKind("intervals")}
      />
      <TimerTab
        active={kind === "timer"}
        icon="stopwatch"
        label="Minutnik"
        ariaLabel="Timer"
        reducedMotion={shouldReduceMotion}
        onClick={() => onChooseKind("timer")}
      />
      <TimerTab
        active={kind === "infinite"}
        icon="infinity"
        label="Ciągły"
        ariaLabel="Infinite"
        reducedMotion={shouldReduceMotion}
        onClick={() => onChooseKind("infinite")}
      />
    </div>
  );
}
