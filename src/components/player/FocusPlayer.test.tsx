import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { DEFAULT_TIMER_SETTINGS, type Track } from "../../types";
import * as audioLib from "../../lib/audio";
import { FocusPlayer } from "./FocusPlayer";

vi.mock("../hub/HubPanel", () => ({
  HubPanel: () => null,
}));

vi.mock("../audio/RemotePlayer", () => ({
  RemotePlayer: () => null,
}));

vi.mock("../settings/TimerSettings", () => ({
  TimerSettings: () => null,
}));

const track: Track = {
  id: "track-1",
  title: "Focus track",
  filename: "focus-track.mp3",
  path: "C:\\music\\focus-track.mp3",
  extension: "mp3",
  source: "managed",
};

function createProps(): ComponentProps<typeof FocusPlayer> {
  return {
    tracks: [track],
    musicDir: "C:\\music",
    currentTrack: track,
    profiles: [
      {
        id: "deep-work",
        name: "Deep Work",
        kind: "builtin",
        theme: "deep",
      },
    ],
    activeProfileId: "deep-work",
    favoriteTrackIds: [],
    favoritesOnly: false,
    currentTrackId: track.id,
    isPlaying: false,
    volume: 0.72,
    progress: 0,
    duration: 0,
    timerLabel: "0:00",
    mode: "deep",
    timerSettings: DEFAULT_TIMER_SETTINGS,
    timerSettingsOpen: false,
    hubOpen: false,
    busy: false,
    error: null,
    browserMode: true,
    windowPinned: false,
    onOpenHub: vi.fn(),
    onCloseHub: vi.fn(),
    onSelectProfile: vi.fn(),
    onCreateProfile: vi.fn(),
    onDeleteProfile: vi.fn(),
    onImport: vi.fn(),
    onAddLink: vi.fn(),
    onDropFiles: vi.fn(),
    remoteSeekRequest: null,
    onRemoteTime: vi.fn(),
    onRemoteDuration: vi.fn(),
    onRemotePlaying: vi.fn(),
    onRemoteEnded: vi.fn(),
    onRemoteError: vi.fn(),
    onRefresh: vi.fn(),
    onOpenFolder: vi.fn(),
    onSelectTrack: vi.fn(),
    onRemoveTrack: vi.fn(),
    onSetFavoritesOnly: vi.fn(),
    onTogglePlay: vi.fn(),
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onSeek: vi.fn(),
    onVolume: vi.fn(),
    onToggleFavorite: vi.fn(),
    onPlayQueue: vi.fn(),
    onOpenTimerSettings: vi.fn(),
    onCloseTimerSettings: vi.fn(),
    onChangeTimerSettings: vi.fn(),
    onClearError: vi.fn(),
    onSetWindowPinned: vi.fn(),
  };
}

describe("FocusPlayer AI category chip", () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("shows a setup action when the Gemini key is missing", async () => {
    vi.stubEnv("VITE_GEMINI_API_KEY", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<FocusPlayer {...createProps()} />);

    const button = await screen.findByRole("button", {
      name: "Set up Gemini to categorize this track",
    });
    expect(button).toHaveTextContent("AI setup");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows retry and loading states after a request failure", async () => {
    vi.stubEnv("VITE_GEMINI_API_KEY", "test-key");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("failure", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ category: "ambient" }) }],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    render(<FocusPlayer {...createProps()} />);

    const retryButton = await screen.findByRole("button", {
      name: "Retry AI category",
    });
    expect(retryButton).toHaveTextContent("Retry AI");

    fireEvent.click(retryButton);
    expect(
      await screen.findByRole("button", { name: "Classifying track" }),
    ).toHaveTextContent("Classifying…");

    await waitFor(() => {
      expect(screen.getByText("AMBIENT")).toBeVisible();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByRole("button", { name: "Retry AI category" }),
    ).not.toBeInTheDocument();
  });

  it("renders the error toast as an assertive alert that reports the message", () => {
    // Regression: `.error-toast` had NO CSS rule at all (the rule targeted a
    // dead `.toast` class), so the toast rendered as unstyled body text and —
    // being the only in-flow child of a `grid-template-rows: auto 1fr auto`
    // shell — created an implicit 4th row that stole height from the timer.
    const onClearError = vi.fn();
    render(
      <FocusPlayer
        {...createProps()}
        error="Choose MP3, WAV, OGG, FLAC, M4A or AAC files."
        onClearError={onClearError}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Choose MP3, WAV, OGG, FLAC, M4A or AAC files.");
    expect(alert).toHaveAttribute("aria-live", "assertive");
    expect(alert).toHaveClass("error-toast");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));
    expect(onClearError).toHaveBeenCalledTimes(1);
  });

  it("shows no toast when there is no error", () => {
    render(<FocusPlayer {...createProps()} error={null} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("adds the final-minute class only when told to", () => {
    // The `.is-timer-final-minute .timer-display::before` warm halo existed in
    // CSS from the start, but nothing ever set the class, so the countdown
    // never reacted to the session running out.
    const { unmount } = render(<FocusPlayer {...createProps()} />);
    expect(document.querySelector(".focus-shell")).not.toHaveClass(
      "is-timer-final-minute",
    );
    unmount();

    render(<FocusPlayer {...createProps()} isTimerFinalMinute />);
    expect(document.querySelector(".focus-shell")).toHaveClass(
      "is-timer-final-minute",
    );
  });

  it("floats the cover only while music is playing", () => {
    // `.cover.is-cover-playing { animation: cover-float ... }` and the
    // `cover-float` keyframes were both present, but the class was never
    // applied — the cover sat perfectly still for every session.
    const { unmount } = render(<FocusPlayer {...createProps()} isPlaying={false} />);
    expect(document.querySelector(".cover")).not.toHaveClass("is-cover-playing");
    unmount();

    render(<FocusPlayer {...createProps()} isPlaying />);
    expect(document.querySelector(".cover")).toHaveClass("is-cover-playing");
  });

  it("places an editable checklist below the timer without a Mini goals heading", () => {
    const onChangeTimerSettings = vi.fn();
    const timerSettings = {
      ...DEFAULT_TIMER_SETTINGS,
      kind: "timer" as const,
      durationMinutes: 25,
      goal: "Finish the outline",
      miniGoals: [
        {
          id: "mini-goal-1",
          text: "Open the document",
          completed: false,
        },
        {
          id: "mini-goal-2",
          text: "Write the first heading",
          completed: true,
        },
      ],
    };

    const onOpenTimerSettings = vi.fn();

    render(
      <FocusPlayer
        {...createProps()}
        timerSettings={timerSettings}
        onChangeTimerSettings={onChangeTimerSettings}
        onOpenTimerSettings={onOpenTimerSettings}
      />,
    );

    expect(screen.queryByText("Mini goals")).not.toBeInTheDocument();
    expect(screen.queryByText("MINI GOALS")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Back" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector(".focus-mini-goals--desktop")).not.toBeNull();

    const timer = screen.getByText("0:00", { selector: ".timer-display" });
    const goal = screen.getByRole("textbox", { name: "Stwórz główne zadanie" });
    expect(goal).toHaveValue(timerSettings.goal);
    const checkbox = screen.getByRole("checkbox", {
      name: "Mark subtask 1 complete",
    });
    expect(
      timer.compareDocumentPosition(goal) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      timer.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(checkbox);
    expect(onChangeTimerSettings).toHaveBeenLastCalledWith({
      ...timerSettings,
      miniGoals: [
        { ...timerSettings.miniGoals[0], completed: true },
        timerSettings.miniGoals[1],
      ],
    });

    fireEvent.change(goal, { target: { value: "Finish the report outline" } });
    fireEvent.blur(goal);
    expect(onChangeTimerSettings).toHaveBeenLastCalledWith({
      ...timerSettings, goal: "Finish the report outline",
    });

    const addSubtask = screen.getByRole("textbox", { name: "Add new subtask" });
    fireEvent.change(addSubtask, { target: { value: "Review the draft" } });
    fireEvent.keyDown(addSubtask, { key: "Enter" });
    expect(onChangeTimerSettings).toHaveBeenLastCalledWith(expect.objectContaining({
      miniGoals: [...timerSettings.miniGoals, expect.objectContaining({ text: "Review the draft" })],
    }));
    expect(onOpenTimerSettings).not.toHaveBeenCalled();
  });

  it("keeps timer taps out of settings and emits one confetti burst after fifteen taps", () => {
    const onOpenTimerSettings = vi.fn();

    render(
      <FocusPlayer
        {...createProps()}
        onOpenTimerSettings={onOpenTimerSettings}
      />,
    );

    const timer = screen.getByText("0:00", { selector: ".timer-display" });
    for (let tap = 0; tap < 15; tap += 1) {
      fireEvent.click(timer);
    }

    expect(onOpenTimerSettings).not.toHaveBeenCalled();
    expect(document.querySelector(".timer-confetti")).not.toBeNull();
    expect(document.querySelector(".timer-tap-burst")).toBeNull();
    expect(document.querySelector(".fireworks-mode")).toBeNull();
  });

  it("keeps the pinned view compact and leaves interval controls in the menu", () => {
    // Pinning manipulates the native window, so the pin control is only
    // enabled in the Tauri runtime. Without this the button is (correctly)
    // disabled under jsdom and the click assertion below cannot hold.
    const runtimeSpy = vi
      .spyOn(audioLib, "isTauriRuntime")
      .mockReturnValue(true);
    const onSetWindowPinned = vi.fn();
    const timerSettings = {
      ...DEFAULT_TIMER_SETTINGS,
      kind: "intervals" as const,
      durationMinutes: 25,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      goal: "Finish the outline",
      miniGoals: [
        {
          id: "mini-goal-1",
          text: "Open the document",
          completed: false,
        },
        {
          id: "mini-goal-2",
          text: "Write the first heading",
          completed: true,
        },
      ],
    };

    render(
      <FocusPlayer
        {...createProps()}
        browserMode={false}
        windowPinned
        timerSettings={timerSettings}
        onSetWindowPinned={onSetWindowPinned}
      />,
    );

    const unpinButton = screen.getByRole("button", { name: /Unpin window/i });
    expect(unpinButton).toBeVisible();
    expect(
      screen.queryByText("Work", { selector: ".timer-phase-pill" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Work interval 40 minutes" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Mark subtask 1 complete" }),
    ).toBeVisible();
    expect(
      screen.getByRole("textbox", { name: "Subtask 2" }),
    ).toHaveValue("Write the first heading");

    fireEvent.click(unpinButton);
    expect(onSetWindowPinned).toHaveBeenCalledWith(false);
    runtimeSpy.mockRestore();
  });

  it("disables the pin control outside the desktop runtime", () => {
    // Regression: the pin button used to be hard-coded as available, so in
    // browser/dev mode it looked interactive but did nothing.
    const runtimeSpy = vi
      .spyOn(audioLib, "isTauriRuntime")
      .mockReturnValue(false);

    const props = createProps();
    render(<FocusPlayer {...props} browserMode windowPinned={false} />);

    expect(
      screen.getByRole("button", { name: /Pin window/i }),
    ).toBeDisabled();
    runtimeSpy.mockRestore();
  });

  it("requires entering a goal before starting the timer when play is clicked", () => {
    const onTogglePlay = vi.fn();
    render(
      <FocusPlayer
        {...createProps()}
        isPlaying={false}
        timerSettings={{
          ...DEFAULT_TIMER_SETTINGS,
          goal: "",
        }}
        onTogglePlay={onTogglePlay}
      />,
    );

    const playBtn = screen.getByRole("button", { name: "Play" });
    fireEvent.click(playBtn);

    expect(onTogglePlay).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Wpisz cel — minimum 20 znaków.");
    expect(document.querySelector(".is-required-error")).not.toBeNull();
  });

  it("allows starting the timer with a sufficiently detailed goal", () => {
    const onTogglePlay = vi.fn();
    const onChangeTimerSettings = vi.fn();
    render(
      <FocusPlayer
        {...createProps()}
        isPlaying={false}
        timerSettings={{
          ...DEFAULT_TIMER_SETTINGS,
          goal: "",
        }}
        onTogglePlay={onTogglePlay}
        onChangeTimerSettings={onChangeTimerSettings}
      />,
    );

    const input = screen.getByRole("textbox", { name: "Stwórz główne zadanie" });
    fireEvent.change(input, { target: { value: "Ukończyć projekt strony" } });

    const playBtn = screen.getByRole("button", { name: "Play" });
    fireEvent.click(playBtn);

    expect(onChangeTimerSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        goal: "Ukończyć projekt strony",
      }),
    );
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it("starts the timer automatically when Enter is pressed on the goal input", () => {
    const onTogglePlay = vi.fn();
    const onChangeTimerSettings = vi.fn();
    render(
      <FocusPlayer
        {...createProps()}
        isPlaying={false}
        timerSettings={{
          ...DEFAULT_TIMER_SETTINGS,
          goal: "",
        }}
        onTogglePlay={onTogglePlay}
        onChangeTimerSettings={onChangeTimerSettings}
      />,
    );

    const input = screen.getByRole("textbox", { name: "Stwórz główne zadanie" });
    fireEvent.change(input, { target: { value: "Napisać testy jednostkowe" } });
    fireEvent.submit(input.closest("form")!);

    expect(onChangeTimerSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        goal: "Napisać testy jednostkowe",
      }),
    );
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
  });

  it.each(["", "a".repeat(19), `  ${"a".repeat(19)}   `])(
    "blocks Play and Enter for a goal shorter than 20 normalized characters: %j",
    (goal) => {
      const props = createProps();
      render(<FocusPlayer {...props} timerSettings={{ ...DEFAULT_TIMER_SETTINGS, goal: "Poprzedni wystarczająco długi cel" }} />);
      const input = screen.getByRole("textbox", { name: "Stwórz główne zadanie" });
      fireEvent.change(input, { target: { value: goal } });
      fireEvent.click(screen.getByRole("button", { name: "Play" }));
      fireEvent.submit(input.closest("form")!);
      expect(props.onTogglePlay).not.toHaveBeenCalled();
      expect(input).toHaveAttribute("aria-invalid", "true");
    },
  );

  it("accepts exactly 20 characters and keeps pause available with a short goal", () => {
    const props = createProps();
    const { rerender } = render(<FocusPlayer {...props} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Stwórz główne zadanie" }), { target: { value: "a".repeat(20) } });
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(props.onTogglePlay).toHaveBeenCalledOnce();
    rerender(<FocusPlayer {...props} isPlaying timerSettings={{ ...DEFAULT_TIMER_SETTINGS, goal: "Krótki cel" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(props.onTogglePlay).toHaveBeenCalledTimes(2);
  });
});
