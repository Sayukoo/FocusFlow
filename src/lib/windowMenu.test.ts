import { describe, expect, it, vi } from "vitest";
import type { WindowMenuEntry } from "./window";
import { windowMenu } from "./windowMenu";

type Options = Parameters<typeof windowMenu>[0];

function createOptions(patch: Partial<Options> = {}): Options {
  return {
    isPlaying: false,
    size: "small",
    corner: "top-right",
    snap: true,
    opacity: 1,
    onTogglePlay: vi.fn(),
    onNextTrack: vi.fn(),
    onSkipPhase: vi.fn(),
    onSize: vi.fn(),
    onCorner: vi.fn(),
    onSnap: vi.fn(),
    onOpacity: vi.fn(),
    onFullWindow: vi.fn(),
    onCompanion: vi.fn(),
    onSettings: vi.fn(),
    onHide: vi.fn(),
    onQuit: vi.fn(),
    ...patch,
  };
}

type Entry = Exclude<WindowMenuEntry, "separator">;
type Leaf = Extract<Entry, { onSelect: () => void }>;

/** An entry by its label, or by the labels on the way to it. */
function find(entries: WindowMenuEntry[], ...path: string[]): Entry | undefined {
  const entry = entries.find(
    (item): item is Entry => item !== "separator" && item.label === path[0],
  );
  if (path.length === 1 || !entry) return entry;
  return "items" in entry ? find(entry.items, ...path.slice(1)) : undefined;
}

describe("windowMenu", () => {
  it("marks what is set and reports a choice", () => {
    const options = createOptions({ opacity: 0.8 });
    const menu = windowMenu(options);

    expect(find(menu, "Rozmiar", "Małe")).toMatchObject({ checked: true });
    expect(find(menu, "Rozmiar", "Pigułka")).toMatchObject({ checked: false });
    expect(find(menu, "Miejsce", "Prawy górny róg")).toMatchObject({ checked: true });
    expect(find(menu, "Miejsce", "Przyciągaj do rogów")).toMatchObject({ checked: true });
    expect(find(menu, "Widoczność w tle", "80%")).toMatchObject({ checked: true });
    expect(find(menu, "Widoczność w tle", "100%")).toMatchObject({ checked: false });

    (find(menu, "Rozmiar", "Pigułka") as Leaf).onSelect();
    expect(options.onSize).toHaveBeenCalledWith("pill");
    (find(menu, "Miejsce", "Lewy dolny róg") as Leaf).onSelect();
    expect(options.onCorner).toHaveBeenCalledWith("bottom-left");
    (find(menu, "Miejsce", "Przyciągaj do rogów") as Leaf).onSelect();
    expect(options.onSnap).toHaveBeenCalledWith(false);
    (find(menu, "Widoczność w tle", "40%") as Leaf).onSelect();
    expect(options.onOpacity).toHaveBeenCalledWith(0.4);
  });

  it("offers the mini sizes, but no corners, in the full window", () => {
    const menu = windowMenu(createOptions({ size: null, isPlaying: true }));
    expect(find(menu, "Pauza")).toBeDefined();
    expect(find(menu, "Małe okienko", "Duże")).toMatchObject({ checked: false });
    expect(find(menu, "Miejsce")).toBeUndefined();
    expect(find(menu, "Pełne okno")).toBeUndefined();
  });

  it("skips a phase only when there are phases", () => {
    expect(find(windowMenu(createOptions()), "Następny etap")).toBeDefined();
    expect(
      find(windowMenu(createOptions({ onSkipPhase: undefined })), "Następny etap"),
    ).toBeUndefined();
  });
});
