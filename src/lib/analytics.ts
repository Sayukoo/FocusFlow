export interface DailyFocusRecord {
  date: string;
  focusTimeSeconds: number;
  sessionsCount: number;
}

export interface FocusAnalyticsStore {
  version: 1;
  history: Record<string, DailyFocusRecord>;
}

export const ANALYTICS_STORAGE_KEYS = [
  "focusflow.analytics",
  "brainfm.analytics",
  "focusflow_analytics",
  "brainfm_analytics",
];

export function getLocalDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function createDefaultAnalyticsStore(): FocusAnalyticsStore {
  return {
    version: 1,
    history: {},
  };
}

/**
 * Merges stores with a per-day MAXIMUM.
 *
 * Max is the right operator here, not "first store wins", because every field
 * in a `DailyFocusRecord` is monotonically non-decreasing within a date: focus
 * seconds only accumulate and a session is only ever appended. A later store
 * can therefore never legitimately hold a *smaller* value for a past day, so
 * `Math.max` is lossless.
 *
 * "First store wins" (tried here previously) is what made the write-back in
 * `loadAnalyticsStore` irreversible: a pre-rename `brainfm.analytics` holding
 * 5 sessions for today plus a fresh `focusflow.analytics` holding 3 merged to
 * 3, that 3 was persisted to the canonical key, and the 5 became permanently
 * unreadable because the canonical key now shadows the legacy one. The
 * accompanying comment claimed max "discards three real sessions" — it does
 * not; max(5, 3) is 5.
 */
export function mergeAnalyticsStores(
  ...stores: (FocusAnalyticsStore | null | undefined)[]
): FocusAnalyticsStore {
  const mergedHistory: Record<string, DailyFocusRecord> = {};

  for (const store of stores) {
    if (!store?.history) continue;
    for (const [dateKey, record] of Object.entries(store.history)) {
      if (!record || typeof record !== "object") continue;
      const existing = mergedHistory[dateKey];
      mergedHistory[dateKey] = {
        date: dateKey,
        focusTimeSeconds: Math.max(
          existing?.focusTimeSeconds ?? 0,
          Math.max(0, record.focusTimeSeconds || 0),
        ),
        sessionsCount: Math.max(
          existing?.sessionsCount ?? 0,
          Math.max(0, record.sessionsCount || 0),
        ),
      };
    }
  }

  return {
    version: 1,
    history: mergedHistory,
  };
}

export function loadAnalyticsStore(): FocusAnalyticsStore {
  try {
    const loadedStores: FocusAnalyticsStore[] = [];
    for (const key of ANALYTICS_STORAGE_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as unknown;
          const normalized = normalizeAnalyticsStore(parsed);
          if (Object.keys(normalized.history).length > 0) {
            loadedStores.push(normalized);
          }
        } catch {
          // Ignore invalid JSON for a key
        }
      }
    }
    if (loadedStores.length === 0) {
      return createDefaultAnalyticsStore();
    }
    const merged = mergeAnalyticsStores(...loadedStores);
    saveAnalyticsStore(merged);
    return merged;
  } catch {
    return createDefaultAnalyticsStore();
  }
}

/**
 * Only the first (canonical) key is written. The legacy aliases are READ so
 * old installs keep their history, but mirroring the payload into all four
 * keys meant four full JSON.stringify + writes on every tracked second.
 */
export function saveAnalyticsStore(store: FocusAnalyticsStore): void {
  try {
    localStorage.setItem(
      ANALYTICS_STORAGE_KEYS[0],
      JSON.stringify({
        ...store,
        history: pruneAnalyticsHistory(store.history),
      }),
    );
  } catch {
    // Storage might be restricted in some environments.
  }
}

/**
 * Credit `seconds` of focus time.
 *
 * `dateStr` defaults to TODAY at CALL time, so a session straddling midnight
 * had its whole tick credited to the new day. Callers that are crediting time
 * that elapsed in the PAST should pass the date the interval STARTED on.
 */
export function addFocusTime(
  store: FocusAnalyticsStore,
  seconds: number,
  dateStr = getLocalDateString(),
): FocusAnalyticsStore {
  if (seconds <= 0) return store;
  const next = cloneAnalyticsStore(store);
  const current = next.history[dateStr] ?? {
    date: dateStr,
    focusTimeSeconds: 0,
    sessionsCount: 0,
  };
  next.history[dateStr] = {
    ...current,
    focusTimeSeconds: current.focusTimeSeconds + seconds,
  };
  return next;
}

export function recordCompletedSession(
  store: FocusAnalyticsStore,
  dateStr = getLocalDateString(),
): FocusAnalyticsStore {
  const next = cloneAnalyticsStore(store);
  const current = next.history[dateStr] ?? {
    date: dateStr,
    focusTimeSeconds: 0,
    sessionsCount: 0,
  };
  next.history[dateStr] = {
    ...current,
    sessionsCount: current.sessionsCount + 1,
  };
  return next;
}

export function isDayActive(record?: DailyFocusRecord): boolean {
  if (!record) return false;
  return record.focusTimeSeconds > 0 || record.sessionsCount > 0;
}

export function calculateStreak(
  store: FocusAnalyticsStore,
  todayStr = getLocalDateString(),
): number {
  let streak = 0;
  const currentDate = parseLocalDate(todayStr);

  const todayRecord = store.history[todayStr];
  const todayIsActive = isDayActive(todayRecord);

  let checkDate = new Date(currentDate);

  if (!todayIsActive) {
    // Check if yesterday was active
    checkDate.setDate(checkDate.getDate() - 1);
    const yesterdayStr = getLocalDateString(checkDate);
    const yesterdayRecord = store.history[yesterdayStr];
    if (!isDayActive(yesterdayRecord)) {
      return 0;
    }
  }

  // Count backwards continuously
  while (true) {
    const dateStr = getLocalDateString(checkDate);
    const record = store.history[dateStr];
    if (isDayActive(record)) {
      streak += 1;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

export function formatFocusDuration(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return "0m";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

export function getPolishSessionsLabel(count: number): string {
  if (count === 1) return "1 sesja";
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return `${count} sesje`;
  }
  return `${count} sesji`;
}

export function formatDailyFocusSummary(
  todaySeconds: number,
  todaySessions: number,
): string {
  const durationText = formatFocusDuration(todaySeconds);
  const sessionsText = getPolishSessionsLabel(todaySessions);
  return `Dzisiaj: ${durationText} skupienia · ${sessionsText}`;
}

export function getTodayStats(
  store: FocusAnalyticsStore,
  todayStr = getLocalDateString(),
): { focusTimeSeconds: number; sessionsCount: number } {
  const record = store.history[todayStr];
  return {
    focusTimeSeconds: record?.focusTimeSeconds ?? 0,
    sessionsCount: record?.sessionsCount ?? 0,
  };
}

export interface DailyStatPoint {
  date: string;
  dayLabel: string;
  focusTimeSeconds: number;
  sessionsCount: number;
  isToday: boolean;
}

const POLISH_DAY_SHORT = ["Nd", "Pn", "Wt", "Śr", "Cz", "Pt", "Sb"];

export function getWeeklyFocusStats(
  store: FocusAnalyticsStore,
  todayStr = getLocalDateString(),
): {
  days: DailyStatPoint[];
  maxSeconds: number;
  totalWeeklySeconds: number;
  totalWeeklySessions: number;
} {
  const todayDate = parseLocalDate(todayStr);
  const days: DailyStatPoint[] = [];
  let totalWeeklySeconds = 0;
  let totalWeeklySessions = 0;
  let maxSeconds = 0;

  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(todayDate);
    d.setDate(d.getDate() - i);
    const dateStr = getLocalDateString(d);
    const record = store.history[dateStr];
    const seconds = record?.focusTimeSeconds ?? 0;
    const sessions = record?.sessionsCount ?? 0;
    const dayLabel = POLISH_DAY_SHORT[d.getDay()] ?? "";

    totalWeeklySeconds += seconds;
    totalWeeklySessions += sessions;
    if (seconds > maxSeconds) {
      maxSeconds = seconds;
    }

    days.push({
      date: dateStr,
      dayLabel,
      focusTimeSeconds: seconds,
      sessionsCount: sessions,
      isToday: dateStr === todayStr,
    });
  }

  return {
    days,
    maxSeconds: Math.max(maxSeconds, 1800), // min scale of 30 mins for bar chart
    totalWeeklySeconds,
    totalWeeklySessions,
  };
}

function normalizeAnalyticsStore(value: unknown): FocusAnalyticsStore {
  const fallback = createDefaultAnalyticsStore();
  if (!value || typeof value !== "object") return fallback;
  const candidate = value as Partial<FocusAnalyticsStore>;
  if (!candidate.history || typeof candidate.history !== "object") {
    return fallback;
  }

  const history: Record<string, DailyFocusRecord> = {};
  for (const [dateKey, recordVal] of Object.entries(candidate.history)) {
    if (recordVal && typeof recordVal === "object") {
      const rec = recordVal as Partial<DailyFocusRecord>;
      if (typeof rec.focusTimeSeconds === "number" && typeof rec.sessionsCount === "number") {
        history[dateKey] = {
          date: dateKey,
          focusTimeSeconds: Math.max(0, rec.focusTimeSeconds),
          sessionsCount: Math.max(0, rec.sessionsCount),
        };
      }
    }
  }

  return {
    version: 1,
    history,
  };
}

/**
 * Focus history is append-only, so without a retention window it grew forever
 * and the whole (ever-growing) object was re-serialised on every tracked
 * second. Two years of daily use is far more than any chart or streak needs.
 */
const ANALYTICS_RETENTION_DAYS = 730;

function pruneAnalyticsHistory(
  history: Record<string, DailyFocusRecord>,
): Record<string, DailyFocusRecord> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - ANALYTICS_RETENTION_DAYS);
  const cutoffStr = getLocalDateString(cutoff);
  const entries = Object.entries(history).filter(
    ([dateKey]) => dateKey >= cutoffStr,
  );
  return entries.length === Object.keys(history).length
    ? history
    : Object.fromEntries(entries);
}

function cloneAnalyticsStore(store: FocusAnalyticsStore): FocusAnalyticsStore {
  return {
    version: 1,
    history: Object.fromEntries(
      Object.entries(store.history).map(([key, record]) => [
        key,
        { ...record },
      ]),
    ),
  };
}

function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0);
}

const DAILY_GOAL_STORAGE_KEY = "brainfm.daily_goal_mins";
const LEGACY_DAILY_GOAL_STORAGE_KEY = "focusflow.daily_goal_mins";
export const DEFAULT_DAILY_GOAL_MINUTES = 240;

/**
 * Fired on `window` after the daily goal is written, so every reader in this
 * window updates immediately. The native `storage` event cannot be used: it is
 * never dispatched in the window that performed the write, and the only writer
 * (the mobile menu's analytics panel) and the reader (the always-visible
 * `FocusStatsBadge`) are in the same window.
 */
export const DAILY_GOAL_CHANGED_EVENT = "focusflow:daily-goal-changed";

export function notifyDailyGoalChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DAILY_GOAL_CHANGED_EVENT));
}

export function loadDailyGoalMinutes(): number {
  try {
    const raw =
      localStorage.getItem(DAILY_GOAL_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_DAILY_GOAL_STORAGE_KEY);
    if (!raw) return DEFAULT_DAILY_GOAL_MINUTES;
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      // Mirror the writer's clamp: a hand-edited or legacy stored value of
      // "99999" would otherwise become a 166-hour goal that can never be met.
      return Math.max(15, Math.min(24 * 60, parsed));
    }
    return DEFAULT_DAILY_GOAL_MINUTES;
  } catch {
    return DEFAULT_DAILY_GOAL_MINUTES;
  }
}

export function saveDailyGoalMinutes(minutes: number): void {
  try {
    // Guard non-finite input: Math.max/min happily propagate NaN, which would
    // be persisted as the literal text "NaN" and break the goal bar forever.
    if (!Number.isFinite(minutes)) return;
    const valid = Math.round(Math.max(15, Math.min(24 * 60, minutes)));
    localStorage.setItem(DAILY_GOAL_STORAGE_KEY, String(valid));
    // The `storage` event only fires in OTHER windows, and the writer (the
    // mobile menu) and the reader (FocusStatsBadge) live in the SAME window, so
    // without an explicit signal the badge kept showing the old target until
    // the user alt-tabbed away and back.
    notifyDailyGoalChanged();
  } catch {
    // Storage restricted
  }
}
