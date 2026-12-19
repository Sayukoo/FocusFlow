import { motion } from "framer-motion";
import {
  INTERVAL_BREAK_PRESETS,
  INTERVAL_WORK_PRESETS,
  type TimerSettings,
  type TimerUnit,
} from "../../../types";

const TIMER_PRESETS = [25, 45, 90] as const;

/** Mirrors the range enforced by normalizeMinutes() in lib/timer.ts. */
const MAX_TIMER_MINUTES = 24 * 60;

/**
 * Smallest value representable in each unit.
 *
 * Hours must accept fractions: the old floor of 1 meant `45 min -> hrs` rounded
 * to "1" (i.e. 60 min) and `20 min -> hrs` to "1" too, so switching the unit
 * silently changed the number the user had typed. 0.25 h == 15 min, which is the
 * finest granularity `normalizeMinutes` can represent below a minute.
 */
const MIN_UNIT_VALUE = 0.25;

function minForUnit(unit: TimerUnit): number {
  return unit === "hr" ? MIN_UNIT_VALUE : 1;
}

function maxForUnit(unit: TimerUnit): number {
  return unit === "hr" ? 24 : MAX_TIMER_MINUTES;
}

function clampCustomAmount(value: number, unit: TimerUnit): number {
  const clamped = Math.min(maxForUnit(unit), Math.max(minForUnit(unit), value));
  // Minutes are integers in the domain (normalizeMinutes rounds); hours keep
  // their fraction so a converted value still means the same duration.
  return unit === "hr" ? Number(clamped.toFixed(2)) : Math.round(clamped);
}

function isValidCustomAmount(value: string, unit: TimerUnit): boolean {
  if (value.trim() === "") return false;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return false;
  return parsed >= minForUnit(unit) - Number.EPSILON && parsed <= maxForUnit(unit);
}

interface TimerDurationControlsProps {
  settings: TimerSettings;
  customAmount: string;
  customUnit: TimerUnit;
  shouldReduceMotion: boolean;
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
  shouldReduceMotion,
  onCustomAmountChange,
  onCustomUnitChange,
  onChoosePreset,
  onChooseIntervalPreset,
  onApplyCustom,
}: TimerDurationControlsProps) {
  const isCustomAmountValid = isValidCustomAmount(customAmount, customUnit);

  if (settings.kind === "timer") {
    return (
      <>
        <motion.div
          className="timer-presets"
          layout={!shouldReduceMotion ? "position" : false}
        >
          {TIMER_PRESETS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              className={
                settings.durationMinutes === minutes
                  ? "timer-preset is-active"
                  : "timer-preset"
              }
              aria-label={`Timer duration ${minutes} minutes`}
              aria-pressed={settings.durationMinutes === minutes}
              onClick={() => onChoosePreset(minutes)}
            >
              {minutes < 60 ? `${minutes} min` : `${minutes / 60} hr`}
            </button>
          ))}
        </motion.div>

        <motion.div
          className="timer-custom"
          layout={!shouldReduceMotion ? "position" : false}
        >
          <input
            type="number"
            min={minForUnit(customUnit)}
            max={maxForUnit(customUnit)}
            step={customUnit === "hr" ? MIN_UNIT_VALUE : 1}
            placeholder="Custom amount"
            value={customAmount}
            aria-label="Custom timer amount"
            aria-invalid={customAmount !== "" && !isCustomAmountValid}
            onChange={(event) => onCustomAmountChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onApplyCustom();
              }
            }}
            onBlur={onApplyCustom}
          />
          <div
            className="timer-unit-toggle"
            role="group"
            aria-label="Timer unit"
          >
            <button
              type="button"
              className={customUnit === "min" ? "is-active" : undefined}
              aria-label="Minutes"
              aria-pressed={customUnit === "min"}
              // Keep focus in the input so the input's `onBlur` -> onApplyCustom
              // cannot commit the typed value under the PREVIOUS unit. Without
              // this, clicking "hrs" applied 45 minutes and then displayed
              // "1" hour, so the next Apply silently jumped to 60 minutes.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onCustomUnitChange("min");
                // Guard the conversion: a non-numeric/empty value would make
                // Math.round produce NaN and write the literal text "NaN"
                // into the field, after which the input could never be applied.
                const hours = Number.parseFloat(customAmount);
                if (!Number.isFinite(hours)) return;
                onCustomAmountChange(
                  String(clampCustomAmount(Math.round(hours * 60), "min")),
                );
              }}
            >
              min
            </button>
            <button
              type="button"
              className={customUnit === "hr" ? "is-active" : undefined}
              aria-label="Hours"
              aria-pressed={customUnit === "hr"}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onCustomUnitChange("hr");
                const minutes = Number.parseFloat(customAmount);
                if (!Number.isFinite(minutes)) return;
                // Keep the fraction: 45 min has to stay 45 min (0.75 hr), not
                // silently become 1 hr.
                onCustomAmountChange(
                  String(clampCustomAmount(minutes / 60, "hr")),
                );
              }}
            >
              hrs
            </button>
          </div>
          {customAmount !== "" && !isCustomAmountValid ? (
            <p className="timer-custom-error" role="alert">
              Podaj liczbę od {minForUnit(customUnit)} do{" "}
              {maxForUnit(customUnit)}{" "}
              {customUnit === "hr" ? "godzin" : "minut"}.
            </p>
          ) : null}
        </motion.div>
      </>
    );
  }

  if (settings.kind === "intervals") {
    return (
      <motion.div
        className="timer-interval-pairs"
        layout={!shouldReduceMotion ? "position" : false}
      >
        <motion.div
          className="timer-interval-group"
          layout={!shouldReduceMotion ? "position" : false}
        >
          <div className="timer-interval-heading">
            <span>Work</span>
            <strong>{settings.workDurationMinutes} min</strong>
          </div>
          <div
            className="timer-interval-presets"
            role="group"
            aria-label="Work duration presets"
          >
            {INTERVAL_WORK_PRESETS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={
                  settings.workDurationMinutes === minutes
                    ? "timer-interval-preset is-active"
                    : "timer-interval-preset"
                }
                aria-label={`Work time ${minutes} minutes`}
                aria-pressed={settings.workDurationMinutes === minutes}
                onClick={() => onChooseIntervalPreset("work", minutes)}
              >
                {minutes}m
              </button>
            ))}
          </div>
        </motion.div>
        <motion.div
          className="timer-interval-group"
          layout={!shouldReduceMotion ? "position" : false}
        >
          <div className="timer-interval-heading">
            <span>Break</span>
            <strong>{settings.breakDurationMinutes} min</strong>
          </div>
          <div
            className="timer-interval-presets"
            role="group"
            aria-label="Break duration presets"
          >
            {INTERVAL_BREAK_PRESETS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={
                  settings.breakDurationMinutes === minutes
                    ? "timer-interval-preset is-active"
                    : "timer-interval-preset"
                }
                aria-label={`Break time ${minutes} minutes`}
                aria-pressed={settings.breakDurationMinutes === minutes}
                onClick={() => onChooseIntervalPreset("break", minutes)}
              >
                {minutes}m
              </button>
            ))}
          </div>
        </motion.div>
      </motion.div>
    );
  }

  return null;
}
