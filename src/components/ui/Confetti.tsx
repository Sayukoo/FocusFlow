import { useEffect, useState, type CSSProperties } from "react";

const VISIBLE_MS = 2_000;
const COLORS = ["#ffd6a0", "#bcecff", "#f5b7d5", "#ffe4ae", "#c7f3d0"];
const PIECES = 14;

/** Pieces fly out evenly in all directions, a little further upwards. */
const STYLES = Array.from({ length: PIECES }, (_, index) => {
  const angle = (index / PIECES) * Math.PI * 2;
  const reach = index % 2 === 0 ? 9 : 6.5;
  return {
    "--confetti-x": `${(Math.cos(angle) * reach).toFixed(1)}rem`,
    "--confetti-y": `${(Math.sin(angle) * reach - 2.5).toFixed(1)}rem`,
    "--confetti-rotation": `${index % 2 === 0 ? 240 : -200}deg`,
    "--confetti-color": COLORS[index % COLORS.length],
    "--confetti-delay": `${(index * 37) % 120}ms`,
  } as CSSProperties;
});

/** Throws confetti from the middle of its parent whenever `burst` grows. */
export function Confetti({ burst }: { burst: number }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (burst === 0) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [burst]);

  if (!visible) return null;
  return (
    <div key={burst} className="timer-confetti" aria-hidden="true">
      {STYLES.map((style, index) => (
        <span key={index} className="timer-confetti-piece" style={style} />
      ))}
    </div>
  );
}
