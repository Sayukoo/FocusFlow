/** Track position: 3:07, or 1:02:09 for long mixes. */
export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

/** Polish plural: 1 utwór, 2 utwory, 5 utworów, 22 utwory. */
export function pluralPl(
  count: number,
  one: string,
  few: string,
  many: string,
): string {
  if (count === 1) return one;
  const lastTwo = count % 100;
  const last = count % 10;
  const isFew = last >= 2 && last <= 4 && !(lastTwo >= 12 && lastTwo <= 14);
  return isFew ? few : many;
}

export function tracksLabel(count: number): string {
  return `${count} ${pluralPl(count, "utwór", "utwory", "utworów")}`;
}

/** 1 → "1×", 1.25 → "1,25×". */
export function formatRate(rate: number): string {
  return `${String(Math.round(rate * 100) / 100).replace(".", ",")}×`;
}
