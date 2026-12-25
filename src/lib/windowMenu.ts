import type { MiniSize, WindowCorner } from "../types";
import { MINI_SIZES, WINDOW_CORNERS } from "./miniWindow";
import type { WindowMenuEntry } from "./window";

interface WindowMenuOptions {
  isPlaying: boolean;
  /** Null for the full window. */
  size: MiniSize | null;
  corner: WindowCorner;
  snap: boolean;
  opacity: number;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onSkipPhase?: () => void;
  onSize: (size: MiniSize) => void;
  onCorner: (corner: WindowCorner) => void;
  onSnap: (snap: boolean) => void;
  onOpacity: (opacity: number) => void;
  onFullWindow: () => void;
  onCompanion: () => void;
  onSettings: () => void;
  onHide: () => void;
  onQuit: () => void;
}

const OPACITIES = [1, 0.8, 0.6, 0.4];

/** What the right mouse button offers, in every size of the window. */
export function windowMenu(options: WindowMenuOptions): WindowMenuEntry[] {
  const { size, onSkipPhase } = options;
  return [
    {
      label: options.isPlaying ? "Pauza" : "Start",
      onSelect: options.onTogglePlay,
    },
    { label: "Następny utwór", onSelect: options.onNextTrack },
    ...(onSkipPhase
      ? [{ label: "Następny etap", onSelect: onSkipPhase }]
      : []),
    "separator",
    {
      label: size ? "Rozmiar" : "Małe okienko",
      items: MINI_SIZES.map(({ id, name }) => ({
        label: name,
        checked: id === size,
        onSelect: () => options.onSize(id),
      })),
    },
    ...(size
      ? [
          {
            label: "Miejsce",
            items: [
              ...WINDOW_CORNERS.map(({ id, name }) => ({
                label: name,
                checked: id === options.corner,
                onSelect: () => options.onCorner(id),
              })),
              "separator" as const,
              {
                label: "Przyciągaj do rogów",
                checked: options.snap,
                onSelect: () => options.onSnap(!options.snap),
              },
            ],
          },
          {
            label: "Widoczność w tle",
            items: OPACITIES.map((opacity) => ({
              label: `${Math.round(opacity * 100)}%`,
              checked: Math.abs(opacity - options.opacity) < 0.05,
              onSelect: () => options.onOpacity(opacity),
            })),
          },
          { label: "Pełne okno", onSelect: options.onFullWindow },
        ]
      : []),
    "separator",
    { label: "Towarzysz…", onSelect: options.onCompanion },
    { label: "Ustawienia…", onSelect: options.onSettings },
    "separator",
    { label: "Schowaj do zasobnika", onSelect: options.onHide },
    { label: "Zakończ", onSelect: options.onQuit },
  ];
}
