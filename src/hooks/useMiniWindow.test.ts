import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { miniLayout, type MiniLayout, type WindowView } from "../lib/miniWindow";
import { useMiniWindow } from "./useMiniWindow";

const applyWindowLayout = vi.hoisted(() =>
  vi.fn<(layout: unknown) => Promise<void>>(async () => {}),
);
vi.mock("../lib/window", () => ({ applyWindowLayout }));

const layoutOf = (size: "large" | "small" | "pill") =>
  miniLayout(size, {
    hasCompanion: true,
    corner: "top-right",
    snap: true,
    gap: false,
  });
const LARGE = layoutOf("large");
const SMALL = layoutOf("small");
const PILL = layoutOf("pill");

function setup(view: WindowView, layout: MiniLayout | null) {
  const onError = vi.fn();
  const shellRef = { current: document.createElement("div") };
  const hook = renderHook(
    (props: { view: WindowView; layout: MiniLayout | null }) =>
      useMiniWindow({ ...props, shellRef, onError }),
    { initialProps: { view, layout } },
  );
  return {
    onError,
    shown: () => hook.result.current,
    change: (next: WindowView, nextLayout: MiniLayout | null) =>
      hook.rerender({ view: next, layout: nextLayout }),
  };
}

const settle = () => act(async () => void (await Promise.resolve()));

afterEach(() => applyWindowLayout.mockReset().mockResolvedValue(undefined));

describe("useMiniWindow", () => {
  it("places the window at the start", () => {
    const { shown } = setup("large", LARGE);
    expect(applyWindowLayout).toHaveBeenCalledExactlyOnceWith(LARGE);
    expect(shown()).toBe("large");
  });

  it("draws a new size only once the window has it", async () => {
    const { shown, change } = setup("large", LARGE);
    let finish = () => {};
    applyWindowLayout.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    change("small", SMALL);
    await settle();
    expect(applyWindowLayout).toHaveBeenLastCalledWith(SMALL);
    expect(shown()).toBe("large");
    await act(async () => finish());
    expect(shown()).toBe("small");
  });

  it("moves without redrawing when only the place changes", () => {
    const { shown, change } = setup("large", LARGE);
    const elsewhere: MiniLayout = { ...LARGE, corner: "bottom-left" };
    change("large", elsewhere);
    expect(applyWindowLayout).toHaveBeenLastCalledWith(elsewhere);
    expect(shown()).toBe("large");
  });

  it("follows the last wish when sizes change quickly", async () => {
    const { shown, change } = setup("large", LARGE);
    change("small", SMALL);
    change("pill", PILL);
    await settle();
    await settle();
    expect(shown()).toBe("pill");
    expect(applyWindowLayout).toHaveBeenLastCalledWith(PILL);
  });

  it("reports a failure and shows the view anyway", async () => {
    const { onError, shown, change } = setup("large", LARGE);
    applyWindowLayout.mockRejectedValueOnce(new Error("Nie da się"));
    change("full", null);
    await settle();
    await settle();
    expect(onError).toHaveBeenCalledWith("Nie da się");
    expect(shown()).toBe("full");
  });
});
