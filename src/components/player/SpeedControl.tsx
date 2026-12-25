import { memo } from "react";
import { formatRate } from "../../lib/format";
import { PLAYBACK_RATES } from "../../types";
import { MenuButton } from "../ui/MenuButton";

interface SpeedControlProps {
  rate: number;
  onChange: (rate: number) => void;
}

export const SpeedControl = memo(function SpeedControl({
  rate,
  onChange,
}: SpeedControlProps) {
  return (
    <MenuButton
      className="speed-control"
      buttonClassName={rate === 1 ? "speed-btn" : "speed-btn is-active"}
      label="Speed controls"
      menuLabel="Playback speed"
      tip="Tempo muzyki"
      tipKey="[ ]"
      trigger={formatRate(rate)}
    >
      {(close) =>
        PLAYBACK_RATES.map((option) => {
          const selected = Math.abs(option - rate) < 0.01;
          return (
            <button
              key={option}
              type="button"
              className={selected ? "menu-item is-selected" : "menu-item"}
              role="menuitemradio"
              aria-checked={selected}
              onClick={() => {
                onChange(option);
                close();
              }}
            >
              {formatRate(option)}
            </button>
          );
        })
      }
    </MenuButton>
  );
});
