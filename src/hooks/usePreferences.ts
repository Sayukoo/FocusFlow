import { useCallback, useState } from "react";
import { loadPreferences, savePreferences } from "../lib/preferences";
import type { Preferences } from "../types";

export function usePreferences() {
  const [preferences, setPreferences] = useState(loadPreferences);

  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...patch };
      savePreferences(next);
      return next;
    });
  }, []);

  return { preferences, updatePreferences };
}
