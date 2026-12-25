import { useEffect, useState } from "react";

/**
 * Keeps a closing panel mounted long enough for its CSS exit animation.
 */
export function usePresence(
  open: boolean,
  exitMs: number,
): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(timer);
  }, [exitMs, open]);

  return { mounted: open || mounted, closing: !open };
}
