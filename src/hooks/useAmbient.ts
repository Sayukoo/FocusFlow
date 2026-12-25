import { useCallback, useEffect, useRef, useState } from "react";
import { createAmbientEngine, type AmbientEngine } from "../lib/ambient";
import { loadAmbientLevels, saveAmbientLevels, SILENT_AMBIENT } from "../lib/preferences";
import type { AmbientLevels, AmbientSoundId } from "../types";

interface UseAmbientOptions {
  isPlaying: boolean;
  followsMusic: boolean;
  duckingMultiplier: number;
}

const SAVE_DELAY_MS = 400;

/**
 * Background sounds. They start when music starts or when a slider is moved
 * (browsers need that first gesture anyway) and, if asked to, stop with it.
 */
export function useAmbient({
  isPlaying,
  followsMusic,
  duckingMultiplier,
}: UseAmbientOptions) {
  const [levels, setLevels] = useState<AmbientLevels>(loadAmbientLevels);
  const [engaged, setEngaged] = useState(false);
  const engineRef = useRef<AmbientEngine | null>(null);
  const wasPlayingRef = useRef(isPlaying);

  const audible = engaged && Object.values(levels).some((level) => level > 0);

  useEffect(() => {
    if (wasPlayingRef.current === isPlaying) return;
    wasPlayingRef.current = isPlaying;
    if (isPlaying) setEngaged(true);
    else if (followsMusic) setEngaged(false);
  }, [followsMusic, isPlaying]);

  useEffect(() => {
    // The engine is created on the first audible moment, never at start-up.
    if (!audible && !engineRef.current) return;
    const engine = (engineRef.current ??= createAmbientEngine());
    engine.setDuck(duckingMultiplier);
    engine.setLevels(levels);
    engine.setAudible(audible);
  }, [audible, duckingMultiplier, levels]);

  useEffect(
    () => () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    },
    [],
  );

  const firstRunRef = useRef(true);
  useEffect(() => {
    if (firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => saveAmbientLevels(levels), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [levels]);

  const setLevel = useCallback((id: AmbientSoundId, level: number) => {
    setEngaged(true);
    setLevels((current) => ({ ...current, [id]: level }));
  }, []);

  const silence = useCallback(() => setLevels(SILENT_AMBIENT), []);

  return { levels, audible, setLevel, silence };
}
