import { useEffect, useState } from "react";
import { getLocalDateString } from "../lib/analytics";

/**
 * Returns the current local date as `YYYY-MM-DD` and re-renders when the
 * calendar day rolls over.
 *
 * Analytics helpers default their "today" to `getLocalDateString()` evaluated at
 * call time, so any `useMemo` keyed only on the store kept reporting yesterday's
 * totals after midnight — and the streak counted yesterday as today — until the
 * next write happened. On an untargeted session that write never comes.
 */
export function useTodayDate(pollMs = 30_000): string {
  const [today, setToday] = useState(() => getLocalDateString());

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = getLocalDateString();
      setToday((prev) => (prev === now ? prev : now));
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [pollMs]);

  return today;
}
