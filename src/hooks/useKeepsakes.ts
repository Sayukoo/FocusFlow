import { useCallback, useState } from "react";
import { loadKeepsakes, saveKeepsakes, type Keepsakes } from "../lib/keepsakes";

export function useKeepsakes() {
  const [keepsakes, setKeepsakes] = useState(loadKeepsakes);

  const updateKeepsakes = useCallback(
    (change: (current: Keepsakes) => Keepsakes) =>
      setKeepsakes((current) => {
        const next = change(current);
        if (next !== current) saveKeepsakes(next);
        return next;
      }),
    [],
  );

  return { keepsakes, updateKeepsakes };
}
