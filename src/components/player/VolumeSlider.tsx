import type { CSSProperties } from "react";
import { Icon } from "../ui/Icon";

interface VolumeSliderProps {
  volume: number;
  label: string;
  className?: string;
  onVolume: (volume: number) => void;
}

export function VolumeSlider({
  volume,
  label,
  className = "",
  onVolume,
}: VolumeSliderProps) {
  const percent = Math.round(volume * 100);
  const icon =
    percent === 0 ? "volume-off" : percent < 40 ? "volume-low" : "volume";
  return (
    <div className={`volume ${className}`.trim()} data-tip={`Głośność ${percent}%`}>
      <Icon name={icon} />
      <input
        type="range"
        className="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        style={{ "--fill": `${percent}%` } as CSSProperties}
        aria-label={label}
        aria-valuetext={`${percent}%`}
        onChange={(event) => onVolume(Number(event.target.value))}
      />
    </div>
  );
}
