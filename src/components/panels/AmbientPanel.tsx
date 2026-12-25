import type { CSSProperties } from "react";
import type { AmbientLevels, AmbientSoundId } from "../../types";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";

interface AmbientPanelProps {
  open: boolean;
  levels: AmbientLevels;
  followsMusic: boolean;
  onLevel: (id: AmbientSoundId, level: number) => void;
  onSilence: () => void;
  onFollowsMusic: (follows: boolean) => void;
  onClose: () => void;
}

const SOUNDS: Array<{ id: AmbientSoundId; name: string; icon: IconName }> = [
  { id: "rain", name: "Deszcz", icon: "rain" },
  { id: "waves", name: "Fale", icon: "waves" },
  { id: "wind", name: "Wiatr", icon: "wind" },
  { id: "fire", name: "Ognisko", icon: "fire" },
  { id: "brown", name: "Szum brązowy", icon: "noise" },
  { id: "purr", name: "Mruczenie", icon: "purr" },
];

export default function AmbientPanel({
  open,
  levels,
  followsMusic,
  onLevel,
  onSilence,
  onFollowsMusic,
  onClose,
}: AmbientPanelProps) {
  const isSilent = SOUNDS.every(({ id }) => levels[id] === 0);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="popover"
      className="ambient-panel"
      label="Dźwięki tła"
      title="Dźwięki tła"
      closeLabel="Zamknij dźwięki tła"
      actions={
        <button
          type="button"
          className="text-btn"
          disabled={isSilent}
          onClick={onSilence}
        >
          Wycisz
        </button>
      }
    >
      <ul className="ambient-list">
        {SOUNDS.map(({ id, name, icon }) => {
          const percent = Math.round(levels[id] * 100);
          return (
            <li key={id} className={percent > 0 ? "is-on" : undefined}>
              <Icon name={icon} size={20} />
              <label htmlFor={`ambient-${id}`}>{name}</label>
              <input
                id={`ambient-${id}`}
                type="range"
                className="range"
                min={0}
                max={1}
                step={0.01}
                value={levels[id]}
                style={{ "--fill": `${percent}%` } as CSSProperties}
                aria-valuetext={percent === 0 ? "wyłączone" : `${percent}%`}
                onChange={(event) => onLevel(id, Number(event.target.value))}
              />
            </li>
          );
        })}
      </ul>
      <label className="switch-row">
        <span>Zatrzymuj razem z muzyką</span>
        <input
          type="checkbox"
          className="switch"
          checked={followsMusic}
          onChange={(event) => onFollowsMusic(event.target.checked)}
        />
      </label>
    </Sheet>
  );
}
