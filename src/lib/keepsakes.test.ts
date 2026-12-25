import { afterEach, describe, expect, it } from "vitest";
import {
  collectEgg,
  EGGS,
  hiddenEgg,
  loadKeepsakes,
  NO_KEEPSAKES,
  normalizeKeepsakes,
  saveKeepsakes,
} from "./keepsakes";

afterEach(() => localStorage.clear());

describe("painted eggs", () => {
  it("hides one a day, always in the same place", () => {
    const egg = hiddenEgg(NO_KEEPSAKES, "2026-12-24");
    expect(egg).toEqual(hiddenEgg(NO_KEEPSAKES, "2026-12-24"));
    expect(egg!.position).toBeGreaterThanOrEqual(0);
    expect(egg!.position).toBeLessThanOrEqual(1);

    const found = collectEgg(NO_KEEPSAKES, "2026-12-24");
    expect(found.eggs).toEqual([egg!.id]);
    expect(hiddenEgg(found, "2026-12-24")).toBeNull();
    expect(collectEgg(found, "2026-12-24")).toBe(found);
  });

  it("brings a new design every day until the set is complete", () => {
    let keepsakes = NO_KEEPSAKES;
    for (let day = 1; day <= EGGS.length + 3; day += 1) {
      keepsakes = collectEgg(keepsakes, `2027-01-${String(day).padStart(2, "0")}`);
    }
    expect(keepsakes.eggs).toEqual(EGGS.map(({ id }) => id));
    expect(hiddenEgg(keepsakes, "2027-02-20")).toBeNull();
  });
});

describe("keepsakes storage", () => {
  it("survives a round trip", () => {
    const keepsakes = { ...collectEgg(NO_KEEPSAKES, "2027-01-02"), stars: 3, pets: 41 };
    saveKeepsakes(keepsakes);
    expect(loadKeepsakes()).toEqual(keepsakes);
  });

  it("drops anything it does not know", () => {
    expect(
      normalizeKeepsakes({ eggs: ["dots", "dots", "x", 4], stars: -2, pets: "9" }),
    ).toEqual({ eggs: ["dots"], lastEggDay: null, stars: 0, pets: 0 });
    localStorage.setItem("focusflow.keepsakes", "{oops");
    expect(loadKeepsakes()).toEqual(NO_KEEPSAKES);
  });
});
