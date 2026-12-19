import { memo, useEffect, useState } from "react";
import {
  formatFocusDuration,
  DAILY_GOAL_CHANGED_EVENT,
  loadDailyGoalMinutes,
} from "../../lib/analytics";
import { Icon } from "../ui/Icon";

interface FocusStatsBadgeProps {
  streakDays: number;
  todaySeconds: number;
}

/**
 * One-line motivation corner: "🔥 12d · 3h 20m" with a hairline daily-goal
 * progress bar underneath. Deliberately NOT a dashboard — a single quiet
 * glanceable line that lives in the top-left corner.
 */
export const FocusStatsBadge = memo(function FocusStatsBadge({
  streakDays,
  todaySeconds,
}: FocusStatsBadgeProps) {
  // Read as state, not a `useMemo(..., [])`: the daily goal is changed from the
  // mobile menu, and a mount-once memo left the badge and its progress bar
  // showing the old target until the app was restarted.
  const [dailyGoalSeconds, setDailyGoalSeconds] = useState(
    () => loadDailyGoalMinutes() * 60,
  );

  useEffect(() => {
    const sync = () => setDailyGoalSeconds(loadDailyGoalMinutes() * 60);
    sync();
    // `DAILY_GOAL_CHANGED_EVENT` is the same-window signal; `storage` and
    // `focus` stay for cross-window changes and for a goal edited while the
    // window was in the background.
    window.addEventListener(DAILY_GOAL_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener(DAILY_GOAL_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  const goalPercent = Math.min(
    100,
    Math.round((todaySeconds / Math.max(1, dailyGoalSeconds)) * 100),
  );
  const goalDone = dailyGoalSeconds > 0 && todaySeconds >= dailyGoalSeconds;

  const title = `Seria: ${streakDays} dni z rzędu · Dzisiaj: ${formatFocusDuration(
    todaySeconds,
  )} z celu ${formatFocusDuration(dailyGoalSeconds)} (${goalPercent}%)`;

  return (
    <div
      className="focus-stats-badge"
      // `aria-label` is ignored on a roleless generic div, and it also
      // disagreed with `title`. Give it a role and one source of truth.
      role="group"
      aria-label={title}
    >
      <div className="focus-stats-badge-line">
        <span
          className={`focus-stats-flame ${streakDays > 0 ? "is-active" : ""}`}
          aria-hidden="true"
        >
          <Icon name="flame" size={13} />
        </span>
        <span className="focus-stats-streak">{streakDays}d</span>
        <span className="focus-stats-sep" aria-hidden="true">
          ·
        </span>
        <span className="focus-stats-today">
          {formatFocusDuration(todaySeconds)}
          {goalDone ? " 🏆" : ""}
        </span>
      </div>
      <div
        className="focus-stats-goal-track"
        role="progressbar"
        aria-valuenow={goalPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${goalPercent}% dziennego celu`}
        aria-label="Dzienny cel skupienia"
      >
        <div
          className={`focus-stats-goal-fill ${goalDone ? "is-completed" : ""}`}
          style={{ width: `${goalPercent}%` }}
        />
      </div>
    </div>
  );
});
