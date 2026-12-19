import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_TIMER_SETTINGS, type TimerSettings } from "../../../types";
import { TimerDurationControls } from "./TimerDurationControls";

/** Stateful harness so typing actually propagates into the component. */
function Harness({ onChangeSpy }: { onChangeSpy?: (value: string) => void }) {
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<"min" | "hr">("min");
  const settings: TimerSettings = {
    ...DEFAULT_TIMER_SETTINGS,
    kind: "timer",
    durationMinutes: 25,
  };
  return (
    <TimerDurationControls
      settings={settings}
      customAmount={amount}
      customUnit={unit}
      shouldReduceMotion
      onCustomAmountChange={(value) => {
        setAmount(value);
        onChangeSpy?.(value);
      }}
      onCustomUnitChange={setUnit}
      onChoosePreset={vi.fn()}
      onChooseIntervalPreset={vi.fn()}
      onApplyCustom={vi.fn()}
    />
  );
}

describe("TimerDurationControls custom amount", () => {
  it("never writes the literal text NaN when switching units", () => {
    // Regression: Math.round(NaN) produced "NaN", which permanently poisoned
    // the field so no custom duration could ever be applied again.
    const spy = vi.fn();
    render(<Harness onChangeSpy={spy} />);

    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Hours" }));

    for (const call of spy.mock.calls) {
      expect(String(call[0])).not.toBe("NaN");
    }
    const input = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(input.value.toLowerCase()).not.toBe("nan");
  });

  it("clamps an out-of-range value to the 0.25..24 hour range", () => {
    render(<Harness />);
    const input = screen.getByRole("spinbutton") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "999" } });
    fireEvent.click(screen.getByRole("button", { name: "Hours" }));

    expect(Number(input.value)).toBeGreaterThanOrEqual(0.25);
    expect(Number(input.value)).toBeLessThanOrEqual(24);
  });

  it("keeps the typed duration when switching minutes -> hours", () => {
    // Regression: 45 min used to round to "1" hr, so the field and the applied
    // duration disagreed (45 vs 60) with no indication anything had changed.
    render(<Harness />);
    const input = screen.getByRole("spinbutton") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Hours" }));

    expect(Number(input.value)).toBeCloseTo(0.75, 5);
  });

  it("keeps the typed duration when switching hours -> minutes", () => {
    render(<Harness />);
    const input = screen.getByRole("spinbutton") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Hours" }));
    fireEvent.click(screen.getByRole("button", { name: "Minutes" }));

    expect(Number(input.value)).toBe(45);
  });

  it("does not apply the custom value under the previous unit", () => {
    // `onBlur` -> onApplyCustom fired before the unit button's onClick, so the
    // typed value was committed in minutes and only then converted for display.
    const onApply = vi.fn();
    function ApplyHarness() {
      const [amount, setAmount] = useState("45");
      const [unit, setUnit] = useState<"min" | "hr">("min");
      return (
        <TimerDurationControls
          settings={{ ...DEFAULT_TIMER_SETTINGS, kind: "timer" }}
          customAmount={amount}
          customUnit={unit}
          shouldReduceMotion
          onCustomAmountChange={setAmount}
          onCustomUnitChange={setUnit}
          onChoosePreset={vi.fn()}
          onChooseIntervalPreset={vi.fn()}
          onApplyCustom={onApply}
        />
      );
    }
    render(<ApplyHarness />);

    fireEvent.mouseDown(screen.getByRole("button", { name: "Hours" }));

    expect(onApply).not.toHaveBeenCalled();
  });

  it("flags an out-of-range value as invalid instead of failing silently", () => {
    render(<Harness />);
    const input = screen.getByRole("spinbutton");

    fireEvent.change(input, { target: { value: "9999" } });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("accepts a valid value without flagging it", () => {
    render(<Harness />);
    const input = screen.getByRole("spinbutton");

    fireEvent.change(input, { target: { value: "45" } });
    expect(input).not.toHaveAttribute("aria-invalid", "true");
  });
});
