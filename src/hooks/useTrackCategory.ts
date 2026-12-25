import { useCallback, useEffect, useRef, useState } from "react";
import {
  categorizeTrackWithStatus,
  getTrackCategory,
  type TrackCategory,
  type TrackCategoryStatus,
} from "../lib/gemini";
import type { Track } from "../types";

/** AI genre of the current track; a new track cancels the previous request. */
export function useTrackCategory(track: Track | null) {
  const [status, setStatus] = useState<TrackCategoryStatus>("idle");
  const [category, setCategory] = useState<TrackCategory | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const requestCategory = useCallback(async (target: Track) => {
    requestRef.current?.abort();
    requestRef.current = null;

    const existing = getTrackCategory(target);
    setCategory(existing);
    if (existing) {
      setStatus("idle");
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;
    setStatus("categorizing");
    try {
      const result = await categorizeTrackWithStatus(target, controller.signal);
      if (controller.signal.aborted) return;
      setStatus(result.status);
      setCategory(result.category);
    } catch {
      if (!controller.signal.aborted) setStatus("request-failed");
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!track) {
      setStatus("idle");
      setCategory(null);
      return;
    }
    void requestCategory(track);
    return () => requestRef.current?.abort();
  }, [requestCategory, track]);

  return { status, category, requestCategory };
}
