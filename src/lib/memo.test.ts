import { describe, expect, it } from "vitest";
import { shallowEqualExcept } from "./memo";

describe("shallowEqualExcept", () => {
  it("ignores the listed keys", () => {
    const onClose = () => {};
    expect(
      shallowEqualExcept(
        { open: false, data: { a: 1 }, onClose },
        { open: false, data: { a: 2 }, onClose },
        ["data"],
      ),
    ).toBe(true);
  });

  it("returns false when a non-ignored prop changed identity", () => {
    expect(
      shallowEqualExcept({ onClose: () => {} }, { onClose: () => {} }, []),
    ).toBe(false);
  });

  it("compares primitive props by value", () => {
    const label = "same";
    expect(
      shallowEqualExcept({ label, count: 1 }, { label, count: 2 }, []),
    ).toBe(false);
    expect(
      shallowEqualExcept({ label, count: 2 }, { label, count: 2 }, []),
    ).toBe(true);
  });

  it("treats NaN props as unchanged", () => {
    expect(shallowEqualExcept({ v: NaN }, { v: NaN }, [])).toBe(true);
  });

  it("detects an added or removed prop", () => {
    expect(shallowEqualExcept({ a: 1 }, { a: 1, b: 2 }, [])).toBe(false);
    expect(shallowEqualExcept({ a: 1, b: 2 }, { a: 1 }, [])).toBe(false);
    expect(shallowEqualExcept({ a: 1, b: 2 }, { a: 1 }, ["b"])).toBe(true);
  });
});
