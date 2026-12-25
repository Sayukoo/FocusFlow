import { useMemo } from "react";
import {
  formatFocusDuration,
  getPolishSessionsLabel,
  getWeeklyFocusStats,
  type FocusAnalyticsStore,
} from "../../lib/analytics";

interface WeeklyFocusChartProps {
  store: FocusAnalyticsStore;
}

/** Seven-day focus bars. Plain CSS; no chart library needed. */
export function WeeklyFocusChart({ store }: WeeklyFocusChartProps) {
  const weekly = useMemo(() => getWeeklyFocusStats(store), [store]);

  return (
    <section className="weekly-chart" aria-label="Statystyki tygodnia">
      <p className="weekly-chart-summary">
        <span>{formatFocusDuration(weekly.totalWeeklySeconds)} skupienia</span>
        <span>{getPolishSessionsLabel(weekly.totalWeeklySessions)}</span>
      </p>

      <div
        className="analytics-chart-bars"
        role="img"
        aria-label={`Wykres skupienia z ostatnich 7 dni: ${formatFocusDuration(
          weekly.totalWeeklySeconds,
        )}`}
      >
        {weekly.days.map((day) => {
          const duration = formatFocusDuration(day.focusTimeSeconds);
          // Short sessions stay visible next to a very long day.
          const height =
            day.focusTimeSeconds > 0
              ? Math.min(
                  100,
                  Math.max(
                    12,
                    Math.round((day.focusTimeSeconds / weekly.maxSeconds) * 100),
                  ),
                )
              : 0;
          return (
            <div
              key={day.date}
              className={
                day.isToday ? "analytics-bar-col is-today" : "analytics-bar-col"
              }
              data-tip={`${day.dayLabel}: ${duration} · ${getPolishSessionsLabel(day.sessionsCount)}`}
            >
              <span className="analytics-bar-val">
                {day.focusTimeSeconds > 0 ? duration : "—"}
              </span>
              <div className="analytics-bar-track">
                <div
                  className="analytics-bar-fill"
                  style={{ height: `${height}%` }}
                />
              </div>
              <span className="analytics-bar-label">{day.dayLabel}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
