import { memo, useRef, useState, type CSSProperties } from "react";
import { useSignal, useSignalValue } from "../../hooks/useSignal";
import { formatClock } from "../../lib/format";
import type { Signal } from "../../lib/signal";

interface SeekBarProps {
  progress: Signal<number>;
  duration: Signal<number>;
  onSeek: (seconds: number) => void;
}

/** PERF: subscribes to whole seconds, so nothing around it re-renders. */
export const SeekBar = memo(function SeekBar({
  progress,
  duration,
  onSeek,
}: SeekBarProps) {
  const total = useSignal(duration);
  const played = useSignalValue(progress, Math.floor);
  const [dragged, setDragged] = useState<number | null>(null);
  const draggingRef = useRef(false);

  const value = Math.min(dragged ?? played, total || 0);
  const percent = total > 0 ? (value / total) * 100 : 0;

  const finishDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (dragged !== null) onSeek(dragged);
    setDragged(null);
  };

  return (
    <div className={total > 0 ? "seek-row" : "seek-row is-empty"}>
      <span className="seek-time">{formatClock(value)}</span>
      <input
        className="range seek"
        type="range"
        min={0}
        max={total || 0}
        step={1}
        value={value}
        disabled={total <= 0}
        style={{ "--fill": `${percent}%` } as CSSProperties}
        aria-label="Seek"
        aria-valuetext={`${formatClock(value)} z ${formatClock(total)}`}
        onPointerDown={() => {
          draggingRef.current = true;
        }}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onChange={(event) => {
          const next = Number(event.target.value);
          // While dragging only the thumb moves; remote players dislike being
          // sent a seek for every pixel.
          if (draggingRef.current) setDragged(next);
          else onSeek(next);
        }}
      />
      <span className="seek-time">{formatClock(total)}</span>
    </div>
  );
});
