import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as gemini from "../../lib/gemini";
import { DEFAULT_TIMER_SETTINGS, type TimerSettings } from "../../types";
import { InlineGoalEditor } from "./InlineGoalEditor";

const goal = "Przygotować konspekt szkolenia";
const improvedGoal = "Napisać konspekt pierwszego modułu szkolenia";

function Harness({ initial = DEFAULT_TIMER_SETTINGS }: { initial?: TimerSettings }) {
  const [settings, setSettings] = useState(initial);
  const [value, setValue] = useState(initial.goal);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  return <>
    <InlineGoalEditor settings={settings} value={value} placeholder="Twój cel…" invalid={false}
      inputRef={inputRef} onValueChange={setValue} onCommit={() => {}}
      onSubmit={(event) => event.preventDefault()} onSettingsChange={setSettings} />
    <button onClick={() => setSettings((current) => ({ ...current, miniGoals: [
      { id: "manual", text: "Ręcznie zmieniony krok", completed: true },
    ], workDurationMinutes: 50 }))}>Edit another subtask</button>
    <output data-testid="settings">{JSON.stringify(settings)}</output>
  </>;
}

beforeEach(() => {
  vi.stubEnv("VITE_GEMINI_API_KEY", "test-key");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe("InlineGoalEditor", () => {
  it("requires 20 normalized characters before sending anything to AI", async () => {
    const generate = vi.spyOn(gemini, "generateMiniGoalsDetailed").mockResolvedValue({ miniGoals: [] });
    render(<Harness />);
    const input = screen.getByRole("textbox", { name: "Stwórz główne zadanie" });
    const ai = screen.getByRole("button", { name: "Ulepsz cel z AI" });
    fireEvent.change(input, { target: { value: `  ${"a".repeat(19)}   ` } });
    expect(ai).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(ai);
    expect(generate).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "a".repeat(20) } });
    expect(ai).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(ai);
    await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  });

  it("merges AI suggestions with the latest manual edits and current settings", async () => {
    let resolve!: (value: gemini.MiniGoalGenerationResult) => void;
    const generate = vi.spyOn(gemini, "generateMiniGoalsDetailed").mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<Harness initial={{ ...DEFAULT_TIMER_SETTINGS, kind: "timer", durationMinutes: 45, goal,
      userAboutMe: "Preferuję małe kroki.", miniGoals: [{ id: "manual", text: "Mój krok", completed: false }] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ulepsz cel z AI" }));
    expect(generate).toHaveBeenCalledWith(goal, expect.objectContaining({
      kind: "timer", workDurationMinutes: 45, breakDurationMinutes: null, userAboutMe: "Preferuję małe kroki.",
    }), expect.any(AbortSignal), "");
    fireEvent.click(screen.getByRole("button", { name: "Edit another subtask" }));
    await act(async () => resolve({ improvedGoal, miniGoals: ["Nowy krok", "Ręcznie zmieniony krok", "Nowy krok"] }));
    expect(screen.getByRole("textbox", { name: "Stwórz główne zadanie" })).toHaveValue(improvedGoal);
    const saved = JSON.parse(screen.getByTestId("settings").textContent!);
    expect(saved.workDurationMinutes).toBe(50);
    expect(saved.miniGoals).toEqual([
      { id: "manual", text: "Ręcznie zmieniony krok", completed: true },
      { id: expect.any(String), text: "Nowy krok", completed: false },
    ]);
  });

  it("asks and accepts a clarification inline", async () => {
    const generate = vi.spyOn(gemini, "generateMiniGoalsDetailed")
      .mockResolvedValueOnce({ miniGoals: [], clarifyingQuestion: "Od którego modułu zaczniesz?" })
      .mockResolvedValueOnce({ improvedGoal, miniGoals: ["Otwórz notatki"] });
    render(<Harness initial={{ ...DEFAULT_TIMER_SETTINGS, goal }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ulepsz cel z AI" }));
    const answer = await screen.findByRole("textbox", { name: "Od którego modułu zaczniesz?" });
    fireEvent.change(answer, { target: { value: "Od pierwszego" } });
    fireEvent.click(screen.getByRole("button", { name: "Użyj odpowiedzi" }));
    await waitFor(() => expect(generate).toHaveBeenLastCalledWith(goal, expect.any(Object), expect.any(AbortSignal), "Od pierwszego"));
    await waitFor(() => expect(answer).not.toBeInTheDocument());
  });

  it("discards a late response if the user changes the goal", async () => {
    let resolve!: (value: gemini.MiniGoalGenerationResult) => void;
    const generate = vi.spyOn(gemini, "generateMiniGoalsDetailed").mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<Harness initial={{ ...DEFAULT_TIMER_SETTINGS, goal }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ulepsz cel z AI" }));
    const signal = generate.mock.calls[0][2]!;
    fireEvent.change(screen.getByRole("textbox", { name: "Stwórz główne zadanie" }), { target: { value: "Teraz przygotuję zupełnie inne zadanie" } });
    expect(signal.aborted).toBe(true);
    await act(async () => resolve({ improvedGoal, miniGoals: ["Stara sugestia"] }));
    expect(screen.getByRole("textbox", { name: "Stwórz główne zadanie" })).toHaveValue("Teraz przygotuję zupełnie inne zadanie");
    expect(JSON.parse(screen.getByTestId("settings").textContent!).miniGoals).toEqual([]);
  });

  it("keeps existing tasks after failure and shows the error beside the goal", async () => {
    vi.spyOn(gemini, "generateMiniGoalsDetailed").mockRejectedValue(new Error("Network error"));
    const initial = { ...DEFAULT_TIMER_SETTINGS, goal, miniGoals: [{ id: "manual", text: "Mój krok", completed: true }] };
    render(<Harness initial={initial} />);
    fireEvent.click(screen.getByRole("button", { name: "Ulepsz cel z AI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się połączyć z AI");
    expect(JSON.parse(screen.getByTestId("settings").textContent!)).toEqual(initial);
  });

  it("opens API setup beside the goal without making a request", () => {
    vi.stubEnv("VITE_GEMINI_API_KEY", "");
    const generate = vi.spyOn(gemini, "generateMiniGoalsDetailed");
    render(<Harness initial={{ ...DEFAULT_TIMER_SETTINGS, goal }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ulepsz cel z AI" }));
    expect(screen.getByLabelText("Klucz API Gemini")).toBeVisible();
    expect(generate).not.toHaveBeenCalled();
  });
});
