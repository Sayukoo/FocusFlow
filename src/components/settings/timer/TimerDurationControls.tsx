import {
  INTERVAL_BREAK_PRESETS,
  INTERVAL_WORK_PRESETS,
  type TimerSettings,
  type TimerUnit,
} from "../../../types";

const TIMER_PRESETS = [25, 45, 90] as const;

interface TimerDurationControlsProps {
  settings: TimerSettings;
  customAmount: string;
  customUnit: TimerUnit;
  onCustomAmountChange: (value: string) => void;
  onCustomUnitChange: (unit: TimerUnit) => void;
  onChoosePreset: (minutes: number) => void;
  onChooseIntervalPreset: (type: "work" | "break", minutes: number) => void;
  onApplyCustom: () => void;
}

export function TimerDurationControls({
  settings,
  customAmount,
  customUnit,
  onCustomAmountChange,
  onCustomUnitChange,
  onChoosePreset,
  onChooseIntervalPreset,
  onApplyCustom,
}: TimerDurationControlsProps) {
  if (settings.kind === "infinite") {
    return (
      <p className="panel-note">
        Zegar liczy w górę, dopóki go nie zatrzymasz. Taki czas nie trafia do
        statystyk.
      </p>
    );
  }

  if (settings.kind === "intervals") {
    return (
      <div className="duration-groups">
        <PresetRow
          title="Praca"
          groupLabel="Work duration presets"
          presets={INTERVAL_WORK_PRESETS}
          selected={settings.workDurationMinutes}
          describe={(minutes) => `Work time ${minutes} minutes`}
          onChoose={(minutes) => onChooseIntervalPreset("work", minutes)}
        />
        <PresetRow
          title="Przerwa"
          groupLabel="Break duration presets"
          presets={INTERVAL_BREAK_PRESETS}
          selected={settings.breakDurationMinutes}
          describe={(minutes) => `Break time ${minutes} minutes`}
          onChoose={(minutes) => onChooseIntervalPreset("break", minutes)}
        />
      </div>
    );
  }

  /** Switching the unit keeps the typed duration, not the typed number. */
  const changeUnit = (unit: TimerUnit) => {
    if (unit === customUnit) return;
    onCustomUnitChange(unit);
    const amount = Number(customAmount);
    if (!customAmount || !Number.isFinite(amount)) return;
    const converted = unit === "min" ? amount * 60 : amount / 60;
    onCustomAmountChange(String(Math.max(1, Math.round(converted))));
  };

  return (
    <div className="duration-groups">
      <PresetRow
        title="Długość"
        groupLabel="Timer duration presets"
        presets={TIMER_PRESETS}
        selected={settings.durationMinutes}
        describe={(minutes) => `Timer duration ${minutes} minutes`}
        onChoose={onChoosePreset}
      />
      <div className="duration-row">
        <span className="duration-title">Inna</span>
        <input
          type="number"
          className="field"
          min="1"
          max={customUnit === "hr" ? 24 : 1440}
          placeholder="np. 60"
          value={customAmount}
          aria-label="Custom timer amount"
          onChange={(event) => onCustomAmountChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") onApplyCustom();
          }}
          onBlur={onApplyCustom}
        />
        <div className="segmented" role="group" aria-label="Timer unit">
          <button
            type="button"
            className={customUnit === "min" ? "is-active" : undefined}
            aria-label="Minutes"
            aria-pressed={customUnit === "min"}
            onClick={() => changeUnit("min")}
          >
            min
          </button>
          <button
            type="button"
            className={customUnit === "hr" ? "is-active" : undefined}
            aria-label="Hours"
            aria-pressed={customUnit === "hr"}
            onClick={() => changeUnit("hr")}
          >
            godz.
          </button>
        </div>
      </div>
    </div>
  );
}

function PresetRow({
  title,
  groupLabel,
  presets,
  selected,
  describe,
  onChoose,
}: {
  title: string;
  groupLabel: string;
  presets: readonly number[];
  selected: number | null;
  describe: (minutes: number) => string;
  onChoose: (minutes: number) => void;
}) {
  return (
    <div className="duration-row" role="group" aria-label={groupLabel}>
      <span className="duration-title">{title}</span>
      {presets.map((minutes) => (
        <button
          key={minutes}
          type="button"
          className={selected === minutes ? "preset is-active" : "preset"}
          aria-label={describe(minutes)}
          aria-pressed={selected === minutes}
          onClick={() => onChoose(minutes)}
        >
          {minutes}
        </button>
      ))}
      <span className="duration-unit">min</span>
    </div>
  );
}
