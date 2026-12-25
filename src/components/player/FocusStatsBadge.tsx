import { memo } from "react";
import { formatFocusDuration } from "../../lib/analytics";
import { pluralPl } from "../../lib/format";

interface FocusStatsBadgeProps {
  streakDays: number;
  todaySeconds: number;
  dailyGoalMinutes: number;
  onOpen: () => void;
}

const RADIUS = 7;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** One quiet line: a ring filling towards the daily goal and today's time. */
export const FocusStatsBadge = memo(function FocusStatsBadge({
  streakDays,
  todaySeconds,
  dailyGoalMinutes,
  onOpen,
}: FocusStatsBadgeProps) {
  const goalSeconds = Math.max(1, dailyGoalMinutes * 60);
  const progress = Math.min(1, todaySeconds / goalSeconds);
  const percent = Math.round(progress * 100);
  const today = formatFocusDuration(todaySeconds);
  const streak = `${streakDays} ${pluralPl(streakDays, "dzień", "dni", "dni")}`;

  return (
    <button
      type="button"
      className={progress >= 1 ? "stats-badge is-done" : "stats-badge"}
      aria-label={`Statystyki. Dzisiaj ${today}, ${percent}% dziennego celu, seria: ${streak}`}
      data-tip={`${percent}% celu na dziś · seria: ${streak}`}
      data-tip-key="S"
      onClick={onOpen}
    >
      <svg className="goal-ring" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="9" r={RADIUS} />
        <circle
          className="goal-ring-fill"
          cx="9"
          cy="9"
          r={RADIUS}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
        />
      </svg>
      <span>{today}</span>
    </button>
  );
});
