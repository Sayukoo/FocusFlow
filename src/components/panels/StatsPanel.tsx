import { formatFocusDuration, type FocusAnalyticsStore } from "../../lib/analytics";
import { pluralPl } from "../../lib/format";
import { WeeklyFocusChart } from "../hub/WeeklyFocusChart";
import { Sheet } from "../ui/Sheet";

interface StatsPanelProps {
  open: boolean;
  store: FocusAnalyticsStore;
  todaySeconds: number;
  streakDays: number;
  dailyGoalMinutes: number;
  onClose: () => void;
}

export default function StatsPanel({
  open,
  store,
  todaySeconds,
  streakDays,
  dailyGoalMinutes,
  onClose,
}: StatsPanelProps) {
  const goalSeconds = dailyGoalMinutes * 60;
  const remaining = goalSeconds - todaySeconds;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="dialog"
      className="stats-panel"
      label="Statystyki skupienia"
      title="Twoje skupienie"
      closeLabel="Zamknij statystyki"
    >
      <dl className="stats-summary">
        <div>
          <dt>Dzisiaj</dt>
          <dd>{formatFocusDuration(todaySeconds)}</dd>
          <p>
            {remaining > 0
              ? `Do celu brakuje ${formatFocusDuration(remaining)}`
              : "Cel na dziś osiągnięty"}
          </p>
        </div>
        <div>
          <dt>Seria</dt>
          <dd>
            {streakDays} {pluralPl(streakDays, "dzień", "dni", "dni")}
          </dd>
          <p>
            {streakDays > 0
              ? "Dni z rzędu ze skupieniem"
              : "Zacznie się od pierwszej sesji"}
          </p>
        </div>
      </dl>
      <WeeklyFocusChart store={store} />
      <p className="panel-note">
        Liczymy czas pracy w sesjach z ustawionym celem, bez przerw i trybu bez
        limitu.
      </p>
    </Sheet>
  );
}
