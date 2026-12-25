import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { CompanionLife } from "../../hooks/useCompanion";
import { COMPANIONS } from "../../lib/companion";
import { Companion } from "./Companion";

const life: CompanionLife = {
  mood: "idle",
  reaction: null,
  beat: 0,
  line: null,
  celebrations: 0,
  pet: vi.fn(),
  notice: vi.fn(),
};

const props: ComponentProps<typeof Companion> = {
  kind: "cat",
  name: "",
  outfit: "none",
  hat: null,
  life,
  x: 300,
  bottom: 100,
  size: 74,
  lively: false,
  talkative: true,
  speaksRight: false,
};

describe("Companion", () => {
  it("answers to its name and to being stroked", () => {
    const { rerender } = render(<Companion {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Pogłaszcz: Kot" }));
    expect(life.pet).toHaveBeenCalledTimes(1);

    rerender(<Companion {...props} name="Gucio" />);
    expect(screen.getByRole("button", { name: "Pogłaszcz: Gucio" })).toBeVisible();
  });

  it("speaks only where there is room for a bubble", () => {
    const talking = { ...life, line: "Dobra robota." };
    const { rerender } = render(<Companion {...props} life={talking} />);
    expect(screen.getByText("Dobra robota.")).toBeInTheDocument();
    rerender(<Companion {...props} life={talking} talkative={false} />);
    expect(document.querySelector(".pet-bubble:not(.is-closing)")).toBeNull();
  });

  it("dreams while asleep and shows hearts when petted", () => {
    const { container, rerender } = render(
      <Companion {...props} life={{ ...life, mood: "asleep" }} />,
    );
    expect(container.querySelector(".pet-dream")).not.toBeNull();
    rerender(<Companion {...props} life={{ ...life, reaction: "petted", beat: 1 }} />);
    expect(container.querySelector(".pet-dream")).toBeNull();
    expect(container.querySelectorAll(".pet-hearts i")).toHaveLength(3);
  });

  it("draws every companion in every mood", () => {
    for (const { id } of COMPANIONS) {
      for (const mood of ["idle", "focus", "rest", "asleep"] as const) {
        const { container, unmount } = render(
          <Companion {...props} kind={id} life={{ ...life, mood }} outfit="scarf" hat="santa" />,
        );
        expect(container.querySelectorAll("svg path").length).toBeGreaterThan(3);
        expect(container.innerHTML).not.toMatch(/NaN|undefined/);
        unmount();
      }
    }
  });
});
