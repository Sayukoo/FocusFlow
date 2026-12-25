import { useEffect, useLayoutEffect, useState } from "react";
import { extractCoverPalette, type CoverPalette } from "../lib/coverPalette";
import {
  applyPalette,
  getTheme,
  resolvePalette,
  resolveThemeId,
  type TerrainKind,
} from "../lib/themes";
import type { ThemeChoice, TimerPhase } from "../types";

const AUTO_THEME_CHECK_MS = 5 * 60_000;

/**
 * Applies the chosen theme to the document; returns the terrain to draw and
 * whether the sky is dark enough for stars.
 */
export function useTheme(
  choice: ThemeChoice,
  phase: TimerPhase | null,
  coverUrl: string | undefined,
): { terrain: TerrainKind; isNight: boolean } {
  const [themeId, setThemeId] = useState(() => resolveThemeId(choice));
  const [cover, setCover] = useState<CoverPalette | null>(null);

  useEffect(() => {
    setThemeId(resolveThemeId(choice));
    if (choice !== "auto") return;
    const timer = window.setInterval(
      () => setThemeId(resolveThemeId(choice)),
      AUTO_THEME_CHECK_MS,
    );
    return () => window.clearInterval(timer);
  }, [choice]);

  useEffect(() => {
    if (themeId !== "cover" || !coverUrl) {
      setCover(null);
      return;
    }
    let active = true;
    void extractCoverPalette(coverUrl).then((palette) => {
      if (active) setCover(palette);
    });
    return () => {
      active = false;
    };
  }, [coverUrl, themeId]);

  useLayoutEffect(() => {
    applyPalette(resolvePalette(themeId, phase, cover));
  }, [cover, phase, themeId]);

  return {
    terrain: getTheme(themeId).terrain,
    isNight: phase === "break" || themeId === "night",
  };
}
