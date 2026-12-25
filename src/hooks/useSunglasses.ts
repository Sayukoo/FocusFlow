import { useEffect, useState, type RefObject } from "react";

const TAPS = 5;
const TAPS_WITHIN_MS = 2_500;
/** The sun of the mini window is small; a near miss counts. */
const MIN_RADIUS = 20;

/** Five quick taps on the sun, and it puts its sunglasses on (or off). */
export function useSunglasses(shellRef: RefObject<HTMLElement | null>): boolean {
  const [worn, setWorn] = useState(false);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let taps: number[] = [];

    const handleClick = (event: MouseEvent) => {
      // The scene ignores the pointer, so the position is what counts.
      if ((event.target as Element).closest("button, input, .sheet")) return;
      const disc = shell
        .querySelector(".scene-sun-disc")
        ?.getBoundingClientRect();
      if (!disc) return;
      const distance = Math.hypot(
        event.clientX - (disc.left + disc.width / 2),
        event.clientY - (disc.top + disc.height / 2),
      );
      if (distance > Math.max(MIN_RADIUS, disc.width / 2)) return;

      const now = Date.now();
      taps = [...taps.filter((time) => now - time < TAPS_WITHIN_MS), now];
      if (taps.length < TAPS) return;
      taps = [];
      setWorn((current) => !current);
    };

    shell.addEventListener("click", handleClick);
    return () => shell.removeEventListener("click", handleClick);
  }, [shellRef]);

  return worn;
}
