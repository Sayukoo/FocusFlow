import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_KEEPSAKES, type Keepsakes } from "../../lib/keepsakes";
import { occasionOn } from "../../lib/occasions";
import { DEFAULT_PREFERENCES } from "../../lib/preferences";
import { SceneLife } from "./SceneLife";

type Props = ComponentProps<typeof SceneLife>;

const DAY = "2026-11-18";
const CHRISTMAS_EVE = occasionOn(new Date("2026-12-24T17:00:00"), "cat");

/** Keeps the finds like the player does and shows them to the test. */
function setup(patch: Partial<Props> = {}) {
  let found: Keepsakes = NO_KEEPSAKES;
  function Harness() {
    const [keepsakes, setKeepsakes] = useState(NO_KEEPSAKES);
    found = keepsakes;
    return (
      <SceneLife
        view="large"
        terrain="hills"
        starry={false}
        preferences={{ ...DEFAULT_PREFERENCES, companion: "cat" }}
        day={DAY}
        lateNight={false}
        occasion={null}
        isPlaying={false}
        phase="work"
        miniGoals={[]}
        listShown={false}
        dailyGoalReached={false}
        perch={null}
        keepsakes={keepsakes}
        onKeepsakes={setKeepsakes}
        {...patch}
      />
    );
  }
  const view = render(<Harness />);
  return { ...view, found: () => found };
}

afterEach(() => vi.useRealTimers());

describe("SceneLife", () => {
  it("hides one egg a day and keeps the ones that were found", () => {
    const { container, found } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Ukryta pisanka" }));
    expect(found()).toMatchObject({ eggs: ["dots"], lastEggDay: DAY });
    expect(screen.queryByRole("button", { name: "Ukryta pisanka" })).toBeNull();
    expect(container.querySelector(".timer-confetti")).not.toBeNull();
  });

  it("counts strokes", () => {
    const { found } = setup();
    const cat = screen.getByRole("button", { name: /^Pogłaszcz/ });
    fireEvent.click(cat);
    fireEvent.click(cat);
    expect(found().pets).toBe(2);
  });

  it("lights the first star on Christmas Eve, and only one", () => {
    const { container, found } = setup({ occasion: CHRISTMAS_EVE });
    expect(container.querySelector(".snowfall")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pierwsza gwiazdka" }));
    expect(found().stars).toBe(1);
    expect(screen.queryByRole("button", { name: "Pierwsza gwiazdka" })).toBeNull();
  });

  it("lets a shooting star be caught at night", () => {
    vi.useFakeTimers();
    const { found } = setup({ starry: true });
    const star = () =>
      screen.queryByRole("button", { name: "Złap spadającą gwiazdę" });
    for (let second = 0; second < 300 && !star(); second += 1) {
      act(() => vi.advanceTimersByTime(1_000));
    }
    fireEvent.pointerDown(star()!);
    expect(found().stars).toBe(1);
    expect(star()).toBeNull();
  });

  it("leaves the pill to the companion alone", () => {
    setup({ view: "pill", occasion: CHRISTMAS_EVE, starry: true });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Pogłaszcz/ })).toBeVisible();
  });
});
