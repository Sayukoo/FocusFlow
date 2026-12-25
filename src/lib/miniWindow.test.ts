import { describe, expect, it } from "vitest";
import { cycleSize, miniLayout, nextCorner, stepSize } from "./miniWindow";

const PLACE = { corner: "top-right", snap: true, gap: false } as const;

describe("mini window sizes", () => {
  it("steps one size at a time and stops at the ends", () => {
    expect(stepSize("large", 1)).toBe("small");
    expect(stepSize("small", 1)).toBe("pill");
    expect(stepSize("pill", 1)).toBe("pill");
    expect(stepSize("pill", -1)).toBe("small");
    expect(stepSize("large", -1)).toBe("large");
    expect(cycleSize("pill")).toBe("large");
  });

  it("makes room above the pill only for a companion", () => {
    const alone = miniLayout("pill", { ...PLACE, hasCompanion: false });
    const together = miniLayout("pill", { ...PLACE, hasCompanion: true });
    expect(alone.areas).toEqual([]);
    expect(together.height).toBeGreaterThan(alone.height);

    // The pill keeps its own size and rests on the bottom edge.
    const [pill, seat] = together.areas;
    expect(pill).toMatchObject({ width: alone.width, height: alone.height });
    expect(pill.y + pill.height).toBe(together.height);
    // The companion touches the pill, so there is no gap to fall through.
    expect(seat.y + seat.height).toBeGreaterThan(pill.y);
  });

  it("sits flush with the screen unless asked not to; the pill never does", () => {
    const gapOf = (size: "large" | "pill", gap: boolean) =>
      miniLayout(size, { ...PLACE, gap, hasCompanion: true }).gap;
    expect(gapOf("large", false)).toBe(0);
    expect(gapOf("large", true)).toBeGreaterThan(0);
    expect(gapOf("pill", false)).toBeGreaterThan(0);
  });
});

it("walks the corners clockwise and comes back", () => {
  let corner = nextCorner("top-right");
  expect(corner).toBe("bottom-right");
  for (let i = 0; i < 3; i += 1) corner = nextCorner(corner);
  expect(corner).toBe("top-right");
});
