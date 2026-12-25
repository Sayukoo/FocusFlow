import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { EGGS, NO_KEEPSAKES } from "../../lib/keepsakes";
import { DEFAULT_PREFERENCES } from "../../lib/preferences";
import CompanionPanel from "./CompanionPanel";

const props = (
  patch: Partial<ComponentProps<typeof CompanionPanel>> = {},
): ComponentProps<typeof CompanionPanel> => ({
  open: true,
  preferences: { ...DEFAULT_PREFERENCES, companion: "cat" },
  totalFocusSeconds: 0,
  keepsakes: NO_KEEPSAKES,
  onPreferences: vi.fn(),
  onClose: vi.fn(),
  ...patch,
});

describe("CompanionPanel", () => {
  it("lets the user choose, name and quiet the companion", () => {
    const options = props();
    render(<CompanionPanel {...options} />);
    expect(screen.getByRole("radio", { name: "Kot" })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: "Kapibara" }));
    expect(options.onPreferences).toHaveBeenCalledWith({ companion: "capybara" });
    fireEvent.change(screen.getByRole("textbox", { name: "Imię towarzysza" }), {
      target: { value: "Gucio" },
    });
    expect(options.onPreferences).toHaveBeenCalledWith({ companionName: "Gucio" });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Odzywa się od czasu do czasu" }),
    );
    expect(options.onPreferences).toHaveBeenCalledWith({ companionTalks: false });
  });

  it("keeps the bunny a secret until the first egg", () => {
    const { rerender } = render(<CompanionPanel {...props()} />);
    const bunny = () => screen.getByRole("radio", { name: "Królik" });
    expect(bunny()).toBeDisabled();
    expect(screen.getByText("???")).toBeVisible();
    rerender(
      <CompanionPanel
        {...props({ keepsakes: { ...NO_KEEPSAKES, eggs: ["dots"], stars: 2 } })}
      />,
    );
    expect(bunny()).toBeEnabled();
    expect(screen.queryByText("???")).toBeNull();
    expect(screen.getByText(/Złapane gwiazdy: 2/)).toBeVisible();
  });

  it("opens outfits with focus time and shows the found eggs", () => {
    const { rerender } = render(<CompanionPanel {...props()} />);
    const locked = () =>
      screen
        .getAllByRole("button")
        .filter((button) => button.classList.contains("chip") && button.hasAttribute("disabled"));
    const before = locked().length;
    expect(before).toBeGreaterThan(0);

    rerender(
      <CompanionPanel
        {...props({
          totalFocusSeconds: 1_000 * 3600,
          keepsakes: { ...NO_KEEPSAKES, eggs: ["dots", "stripes"] },
        })}
      />,
    );
    expect(locked()).toHaveLength(0);
    const shelf = screen.getByRole("list", { name: "Kolekcja pisanek" });
    expect(within(shelf).getAllByRole("listitem")).toHaveLength(EGGS.length);
    expect(within(shelf).getByRole("listitem", { name: "W groszki" })).toBeVisible();
    expect(
      within(shelf).getAllByRole("listitem", { name: "Jeszcze nieznaleziona" }),
    ).toHaveLength(EGGS.length - 2);
  });

  it("hides what makes no sense without a companion", () => {
    render(
      <CompanionPanel
        {...props({ preferences: { ...DEFAULT_PREFERENCES, companion: "none" } })}
      />,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("list", { name: "Kolekcja pisanek" })).toBeVisible();
  });
});
