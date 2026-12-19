import { beforeEach, describe, expect, it } from "vitest";
import { loadRepeatEnabled, saveRepeatEnabled } from "./repeat";

describe("repeat persistence", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("defaults to false when no preference is stored", () => {
    expect(loadRepeatEnabled()).toBe(false);
  });

  it("persists and reads true", () => {
    saveRepeatEnabled(true);
    expect(loadRepeatEnabled()).toBe(true);
  });

  it("persists and reads false", () => {
    saveRepeatEnabled(true);
    expect(loadRepeatEnabled()).toBe(true);
    saveRepeatEnabled(false);
    expect(loadRepeatEnabled()).toBe(false);
  });
});
