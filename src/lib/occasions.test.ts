import { describe, expect, it } from "vitest";
import {
  easterSunday,
  isLateNight,
  isWishingMinute,
  occasionOn,
} from "./occasions";

const day = (year: number, month: number, date: number, hour = 12, minute = 0) =>
  new Date(year, month - 1, date, hour, minute);

describe("easterSunday", () => {
  it.each([
    [2024, 3, 31],
    [2025, 4, 20],
    [2026, 4, 5],
    [2027, 3, 28],
    [2038, 4, 25],
  ])("%i", (year, month, date) => {
    expect(easterSunday(year)).toEqual(new Date(year, month - 1, date));
  });
});

describe("occasionOn", () => {
  it("finds fixed and movable days", () => {
    expect(occasionOn(day(2026, 12, 24))).toMatchObject({ hat: "santa", star: true });
    expect(occasionOn(day(2027, 1, 1))?.fireworks).toBe(true);
    // Fat Thursday always falls 52 days before Easter.
    expect(occasionOn(day(2026, 2, 12))?.id).toBe("fat-thursday");
    expect(occasionOn(day(2027, 2, 4))?.id).toBe("fat-thursday");
    // The day after a change to summer time has 23 hours behind it.
    expect(occasionOn(day(2027, 3, 29, 0, 5))?.id).toBe("wet-monday");
  });

  it("keeps cat days for cats", () => {
    expect(occasionOn(day(2027, 2, 17), "cat")?.id).toBe("cat-day");
    expect(occasionOn(day(2027, 2, 17), "owl")).toBeNull();
    expect(occasionOn(day(2026, 11, 13), "cat")?.id).toBe("friday-13");
  });

  it("leaves ordinary days alone", () => {
    expect(occasionOn(day(2026, 7, 8), "cat")).toBeNull();
  });
});

it("knows the small hours and the wishing minutes", () => {
  expect(isLateNight(day(2026, 7, 8, 0, 30))).toBe(true);
  expect(isLateNight(day(2026, 7, 8, 5, 0))).toBe(false);
  expect(isWishingMinute(day(2026, 7, 8, 11, 11))).toBe(true);
  expect(isWishingMinute(day(2026, 7, 8, 22, 22))).toBe(true);
  expect(isWishingMinute(day(2026, 7, 8, 11, 12))).toBe(false);
});
