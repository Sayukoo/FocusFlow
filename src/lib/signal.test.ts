import { describe, expect, it, vi } from "vitest";
import { createSignal } from "./signal";

describe("createSignal", () => {
  it("notifies subscribers only when the value actually changes", () => {
    const signal = createSignal(0);
    const listener = vi.fn();
    const unsubscribe = signal.subscribe(listener);

    signal.set(0);
    expect(listener).not.toHaveBeenCalled();

    signal.set(1);
    expect(signal.get()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    signal.set(2);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
