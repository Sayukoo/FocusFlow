import { useEffect, useState } from "react";
import { getLocalDateString } from "../lib/analytics";
import { isLateNight } from "../lib/occasions";

const CHECK_MS = 60_000;

function readMoment(): string {
  const now = new Date();
  return `${getLocalDateString(now)}${isLateNight(now) ? " late" : ""}`;
}

/** Today's date and whether it is the middle of the night. */
export function useDayMoment(): { day: string; lateNight: boolean } {
  // One string, so that a minute without news does not render anything.
  const [moment, setMoment] = useState(readMoment);
  useEffect(() => {
    const timer = window.setInterval(() => setMoment(readMoment()), CHECK_MS);
    return () => window.clearInterval(timer);
  }, []);
  const [day, late] = moment.split(" ");
  return { day, lateNight: late !== undefined };
}
