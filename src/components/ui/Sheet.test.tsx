import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sheet } from "./Sheet";
import { TooltipHost } from "./TooltipHost";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function Example({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      <button type="button">Otwórz</button>
      <Sheet
        open={open}
        onClose={onClose}
        variant="dialog"
        label="Panel"
        title="Panel"
        closeLabel="Zamknij panel"
      >
        <input aria-label="Pole" data-autofocus />
        <button type="button">Ostatni</button>
      </Sheet>
    </>
  );
}

describe("Sheet", () => {
  it("moves focus in, keeps it there and gives it back", () => {
    const { rerender } = render(<Example open={false} onClose={vi.fn()} />);
    const opener = screen.getByRole("button", { name: "Otwórz" });
    opener.focus();

    rerender(<Example open onClose={vi.fn()} />);
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("textbox", { name: "Pole" })).toHaveFocus();

    const last = screen.getByRole("button", { name: "Ostatni" });
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    const [, close] = screen.getAllByRole("button", { name: "Zamknij panel" });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    rerender(<Example open={false} onClose={vi.fn()} />);
    expect(opener).toHaveFocus();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes with Escape unless a field used the key", () => {
    const onClose = vi.fn();
    render(<Example open onClose={onClose} />);
    const field = screen.getByRole("textbox", { name: "Pole" });

    field.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("TooltipHost", () => {
  it("shows one delegated tip after a delay and hides it on press", () => {
    render(
      <>
        <button type="button" data-tip="Biblioteka" data-tip-key="L">
          x
        </button>
        <TooltipHost />
      </>,
    );
    const button = screen.getByRole("button");
    fireEvent.pointerOver(button);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip")).toHaveTextContent("BibliotekaL");
    fireEvent.pointerDown(button);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    // The button changes under a resting pointer: no tip until it has left.
    fireEvent.pointerOver(button);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.pointerOver(document.body);
    fireEvent.pointerOver(button);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
