import { useCallback, useState } from "react";
import {
  addThought,
  createThought,
  loadThoughts,
  saveThoughts,
} from "../lib/thoughts";
import type { ParkedThought } from "../types";

export function useThoughts() {
  const [thoughts, setThoughts] = useState<ParkedThought[]>(loadThoughts);

  const update = useCallback(
    (change: (current: ParkedThought[]) => ParkedThought[]) => {
      setThoughts((current) => {
        const next = change(current);
        saveThoughts(next);
        return next;
      });
    },
    [],
  );

  const parkThought = useCallback(
    (text: string) => {
      const thought = createThought(text);
      if (thought) update((current) => addThought(current, thought));
    },
    [update],
  );

  const removeThought = useCallback(
    (id: string) => update((current) => current.filter((item) => item.id !== id)),
    [update],
  );

  return { thoughts, parkThought, removeThought };
}
