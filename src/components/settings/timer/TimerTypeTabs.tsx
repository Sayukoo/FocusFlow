import type { TimerKind } from "../../../types";

interface TimerTypeTabsProps {
  kind: TimerKind;
  onChooseKind: (kind: TimerKind) => void;
}

const KINDS: Array<{ kind: TimerKind; label: string; ariaLabel: string }> = [
  { kind: "intervals", label: "Interwały", ariaLabel: "Intervals" },
  { kind: "timer", label: "Minutnik", ariaLabel: "Timer" },
  { kind: "infinite", label: "Bez limitu", ariaLabel: "Infinite" },
];

export function TimerTypeTabs({ kind, onChooseKind }: TimerTypeTabsProps) {
  return (
    <div className="segmented" role="tablist" aria-label="Timer type">
      {KINDS.map((option) => (
        <button
          key={option.kind}
          type="button"
          role="tab"
          aria-selected={option.kind === kind}
          aria-label={option.ariaLabel}
          className={option.kind === kind ? "is-active" : undefined}
          onClick={() => onChooseKind(option.kind)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
