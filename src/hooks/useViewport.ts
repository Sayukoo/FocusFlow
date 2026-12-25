import { useEffect, useState } from "react";

export interface Size {
  width: number;
  height: number;
}

const read = (): Size => ({
  width: window.innerWidth,
  height: window.innerHeight,
});

/** Size of the window, updated once per frame at most while it is resized. */
export function useViewport(): Size {
  const [size, setSize] = useState(read);
  useEffect(() => {
    let frame = 0;
    const handleResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSize(read()));
    };
    window.addEventListener("resize", handleResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", handleResize);
    };
  }, []);
  return size;
}
