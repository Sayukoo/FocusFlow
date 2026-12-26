import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES, SILENT_AMBIENT } from "../../lib/preferences";
import { DEFAULT_TIMER_SETTINGS } from "../../types";
import AmbientPanel from "./AmbientPanel";
import SettingsPanel from "./SettingsPanel";
import StatsPanel from "./StatsPanel";
import ThoughtsPanel from "./ThoughtsPanel";

describe("SettingsPanel", () => {
  it("reports theme, toggle and goal changes", () => {
    const onPreferences = vi.fn();
    const onTimerSettings = vi.fn();
    const onDailyGoal = vi.fn();
    const onPlayCue = vi.fn();
    render(
      <SettingsPanel
        open
        preferences={DEFAULT_PREFERENCES}
        timerSettings={DEFAULT_TIMER_SETTINGS}
        dailyGoalMinutes={120}
        onPreferences={onPreferences}
        onTimerSettings={onTimerSettings}
        onPlayCue={onPlayCue}
        onDailyGoal={onDailyGoal}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole("radio", { name: "Zmierzch" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Pora dnia" }));
    expect(onPreferences).toHaveBeenCalledWith({ theme: "auto" });

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Dźwięk startu, przerwy i końca" }),
    );
    expect(onTimerSettings).toHaveBeenCalledWith({
      ...DEFAULT_TIMER_SETTINGS,
      phaseSoundEnabled: !DEFAULT_TIMER_SETTINGS.phaseSoundEnabled,
    });

    fireEvent.click(screen.getByRole("button", { name: "Przerwa" }));
    expect(onPlayCue).toHaveBeenCalledWith("break");

    fireEvent.change(screen.getByRole("slider", { name: /Dzienny cel/ }), {
      target: { value: "180" },
    });
    expect(onDailyGoal).toHaveBeenCalledWith(180);
  });
});

describe("ThoughtsPanel", () => {
  it("parks, promotes and finishes thoughts", () => {
    const thought = { id: "t1", text: "Odpisać Ani", createdAt: 1 };
    const onPark = vi.fn();
    const onRemove = vi.fn();
    const onPromote = vi.fn();
    render(
      <ThoughtsPanel
        open
        thoughts={[thought]}
        onPark={onPark}
        onRemove={onRemove}
        onPromote={onPromote}
        onClose={vi.fn()}
      />,
    );

    const field = screen.getByRole("textbox", { name: "Nowa myśl" });
    fireEvent.change(field, { target: { value: "Kupić mleko" } });
    fireEvent.click(screen.getByRole("button", { name: "Zaparkuj myśl" }));
    expect(onPark).toHaveBeenCalledWith("Kupić mleko");
    expect(field).toHaveValue("");

    fireEvent.click(
      screen.getByRole("button", { name: "Dodaj do podzadań: Odpisać Ani" }),
    );
    expect(onPromote).toHaveBeenCalledWith(thought);
    fireEvent.click(
      screen.getByRole("button", { name: "Załatwione: Odpisać Ani" }),
    );
    expect(onRemove).toHaveBeenCalledWith("t1");
  });
});

describe("AmbientPanel", () => {
  it("changes levels and offers silence only when something plays", () => {
    const onLevel = vi.fn();
    const props = {
      open: true,
      followsMusic: true,
      onLevel,
      onSilence: vi.fn(),
      onFollowsMusic: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(<AmbientPanel {...props} levels={SILENT_AMBIENT} />);
    expect(screen.getByRole("button", { name: "Wycisz" })).toBeDisabled();
    fireEvent.change(screen.getByRole("slider", { name: "Deszcz" }), {
      target: { value: "0.5" },
    });
    expect(onLevel).toHaveBeenCalledWith("rain", 0.5);

    rerender(<AmbientPanel {...props} levels={{ ...SILENT_AMBIENT, rain: 0.5 }} />);
    expect(screen.getByRole("button", { name: "Wycisz" })).toBeEnabled();
    expect(screen.getByRole("slider", { name: "Deszcz" })).toHaveAttribute(
      "aria-valuetext",
      "50%",
    );
  });
});

describe("StatsPanel", () => {
  it("shows what is left of the daily goal and the streak", () => {
    const props = { open: true, store: { version: 1 as const, history: {} },
      dailyGoalMinutes: 60, onClose: vi.fn() };
    const { rerender } = render(
      <StatsPanel {...props} todaySeconds={1_800} streakDays={1} />,
    );
    expect(screen.getByText("1 dzień")).toBeInTheDocument();
    expect(screen.getByText("Do celu brakuje 30m")).toBeInTheDocument();

    rerender(<StatsPanel {...props} todaySeconds={3_600} streakDays={4} />);
    expect(screen.getByText("4 dni")).toBeInTheDocument();
    expect(screen.getByText("Cel na dziś osiągnięty")).toBeInTheDocument();
  });
});
