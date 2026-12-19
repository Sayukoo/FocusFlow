import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { PlaybackControls } from "./PlaybackControls";

function createProps(): ComponentProps<typeof PlaybackControls> {
  return {
    isPlaying: false,
    progress: 0,
    duration: 180,
    onTogglePlay: vi.fn(),
    onNext: vi.fn(),
    onPrevious: vi.fn(),
    onSeek: vi.fn(),
  };
}

describe("PlaybackControls shuffle toggle", () => {
  it("hides the shuffle button when no toggle handler is provided", () => {
    render(<PlaybackControls {...createProps()} />);
    expect(
      screen.queryByRole("button", { name: /shuffle/i }),
    ).not.toBeInTheDocument();
  });

  it("renders an inactive shuffle button and toggles on click", () => {
    const onToggleShuffle = vi.fn();
    render(
      <PlaybackControls
        {...createProps()}
        shuffleEnabled={false}
        onToggleShuffle={onToggleShuffle}
      />,
    );

    const button = screen.getByRole("button", { name: "Enable shuffle" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).not.toHaveClass("is-active");

    fireEvent.click(button);
    expect(onToggleShuffle).toHaveBeenCalledTimes(1);
  });

  it("renders an active shuffle button when enabled", () => {
    render(
      <PlaybackControls
        {...createProps()}
        shuffleEnabled
        onToggleShuffle={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: "Disable shuffle" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveClass("is-active");
  });
});

describe("PlaybackControls repeat toggle", () => {
  it("hides the repeat button when no toggle handler is provided", () => {
    render(<PlaybackControls {...createProps()} />);
    expect(
      screen.queryByRole("button", { name: /repeat/i }),
    ).not.toBeInTheDocument();
  });

  it("renders an inactive repeat button and toggles on click", () => {
    const onToggleRepeat = vi.fn();
    render(
      <PlaybackControls
        {...createProps()}
        repeatEnabled={false}
        onToggleRepeat={onToggleRepeat}
      />,
    );

    const button = screen.getByRole("button", { name: "Enable repeat" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).not.toHaveClass("is-active");

    fireEvent.click(button);
    expect(onToggleRepeat).toHaveBeenCalledTimes(1);
  });

  it("renders an active repeat button when enabled", () => {
    render(
      <PlaybackControls
        {...createProps()}
        repeatEnabled
        onToggleRepeat={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: "Disable repeat" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveClass("is-active");
  });
});

describe("PlaybackControls speed popover", () => {
  it("closes on Escape and returns focus to the trigger", () => {
    // Regression: the popover only listened for an outside mousedown, so
    // Escape did nothing while it was open and the global shortcut handler
    // ignores Escape while an overlay is up — leaving it stuck open with no
    // keyboard way out.
    const onPlaybackRateChange = vi.fn();
    render(
      <PlaybackControls
        {...createProps()}
        playbackRate={1}
        onPlaybackRateChange={onPlaybackRateChange}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Speed controls" });
    fireEvent.click(trigger);
    expect(
      screen.getByRole("group", { name: "Playback speed" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /1\.5x/ }));
    expect(onPlaybackRateChange).toHaveBeenCalledWith(1.5);
    // Picking an option dismisses it, as before.
    expect(
      screen.queryByRole("group", { name: "Playback speed" }),
    ).not.toBeInTheDocument();

    // Reopen and dismiss with the keyboard.
    fireEvent.click(trigger);
    expect(
      screen.getByRole("group", { name: "Playback speed" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("group", { name: "Playback speed" }),
    ).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("leaves Escape alone while the popover is closed", () => {
    const onPlaybackRateChange = vi.fn();
    render(
      <PlaybackControls
        {...createProps()}
        playbackRate={1}
        onPlaybackRateChange={onPlaybackRateChange}
      />,
    );

    expect(
      screen.queryByRole("menu", { name: "Playback speed" }),
    ).not.toBeInTheDocument();
    // Escape must still reach the app-level handler, so it is not consumed
    // or default-prevented when there is nothing open here.
    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
