import type { CompanionKind, HatKind } from "../types";

/** A day on which the scene and the companion dress up. */
export interface Occasion {
  id: string;
  greeting: string;
  hat?: HatKind;
  snow?: boolean;
  /** The first star of Christmas Eve. */
  star?: boolean;
  fireworks?: boolean;
}

/** Easter Sunday (Gregorian calendar, Meeus/Jones/Butcher). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** Whole days from `from` to `to`, ignoring the time of day and DST. */
function daysBetween(from: Date, to: Date): number {
  const day = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day(to) - day(from)) / 86_400_000);
}

const FIXED: Record<string, Occasion> = {
  "1-1": {
    id: "new-year",
    greeting: "Szczęśliwego Nowego Roku!",
    hat: "party",
    fireworks: true,
  },
  "2-14": {
    id: "valentine",
    greeting: "Lubię tu z Tobą siedzieć.",
    hat: "hearts",
  },
  "3-21": { id: "spring", greeting: "Pierwszy dzień wiosny!", hat: "flower" },
  "4-1": {
    id: "april-fools",
    greeting: "Dzień dobry, jestem królikiem. Serio.",
    hat: "bunny-ears",
  },
  "10-31": { id: "halloween", greeting: "Cukierek albo psikus?", hat: "witch" },
  "12-6": {
    id: "saint-nicholas",
    greeting: "Mikołajki! Zajrzyj do buta.",
    hat: "santa",
  },
  "12-24": {
    id: "christmas-eve",
    greeting: "Wesołych Świąt!",
    hat: "santa",
    snow: true,
    star: true,
  },
  "12-25": {
    id: "christmas",
    greeting: "Wesołych Świąt!",
    hat: "santa",
    snow: true,
  },
  "12-26": {
    id: "christmas",
    greeting: "Drugi dzień świąt. Bez pośpiechu.",
    hat: "santa",
    snow: true,
  },
  "12-31": {
    id: "new-year-eve",
    greeting: "Ostatni dzień roku. Dobra robota!",
    hat: "party",
  },
};

/** Movable feasts, in days from Easter Sunday. */
const MOVABLE: Record<number, Occasion> = {
  [-52]: {
    id: "fat-thursday",
    greeting: "Tłusty czwartek! Pączek to też przerwa.",
    hat: "doughnut",
  },
  0: { id: "easter", greeting: "Wesołych Świąt!", hat: "bunny-ears" },
  1: {
    id: "wet-monday",
    greeting: "Śmigus-dyngus! Mnie nie oblewaj.",
    hat: "bunny-ears",
  },
};

export function occasionOn(
  date: Date,
  companion: CompanionKind | "none" = "none",
): Occasion | null {
  const movable = MOVABLE[daysBetween(easterSunday(date.getFullYear()), date)];
  if (movable) return movable;

  const fixed = FIXED[`${date.getMonth() + 1}-${date.getDate()}`];
  if (fixed) return fixed;

  if (companion === "cat") {
    if (date.getMonth() === 1 && date.getDate() === 17) {
      return {
        id: "cat-day",
        greeting: "Dziś Dzień Kota. Należy mi się głaskanie.",
        hat: "crown",
      };
    }
    if (date.getDate() === 13 && date.getDay() === 5) {
      return {
        id: "friday-13",
        greeting: "Piątek trzynastego. Ja przynoszę szczęście.",
      };
    }
  }
  return null;
}

/** Between midnight and five the companion puts its nightcap on. */
export function isLateNight(date: Date): boolean {
  return date.getHours() < 5;
}

/** 11:11 and 22:22 are for making wishes. */
export function isWishingMinute(date: Date): boolean {
  const hour = date.getHours();
  return (hour === 11 || hour === 22) && date.getMinutes() === hour;
}
