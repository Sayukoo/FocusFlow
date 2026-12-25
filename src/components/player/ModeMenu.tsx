import { memo } from "react";
import { pluralPl } from "../../lib/format";
import type { TimerKind, TimerSettings } from "../../types";
import { Icon, type IconName } from "../ui/Icon";
import { MenuButton } from "../ui/MenuButton";

interface ModeMenuProps {
  /** What the session is doing right now, e.g. "Skupienie · runda 1". */
  status: string;
  settings: TimerSettings;
  onSelect: (kind: TimerKind) => void;
  onOpenSettings: () => void;
}

interface Mode {
  kind: TimerKind;
  icon: IconName;
  name: string;
  label: string;
  describe: (settings: TimerSettings) => string;
}

const MODES: Mode[] = [
  {
    kind: "intervals",
    icon: "intervals",
    name: "Interwały",
    label: "Tryb interwałów",
    describe: (settings) =>
      `${settings.workDurationMinutes} min pracy, ${settings.breakDurationMinutes} min przerwy`,
  },
  {
    kind: "timer",
    icon: "stopwatch",
    name: "Minutnik",
    label: "Tryb minutnika",
    describe: (settings) => {
      const minutes = settings.durationMinutes ?? 25;
      return `Jedna sesja, ${minutes} ${pluralPl(minutes, "minuta", "minuty", "minut")}`;
    },
  },
  {
    kind: "infinite",
    icon: "infinity",
    name: "Bez limitu",
    label: "Tryb ciągły",
    describe: () => "Zegar tylko liczy czas",
  },
];

/** The phase line doubles as the switch between the three kinds of session. */
export const ModeMenu = memo(function ModeMenu({
  status,
  settings,
  onSelect,
  onOpenSettings,
}: ModeMenuProps) {
  return (
    <MenuButton
      className="mode-menu"
      buttonClassName="phase-name"
      label={`${status}. Zmień tryb sesji`}
      menuLabel="Tryb sesji"
      tip="Zmień tryb"
      trigger={
        <>
          {status}
          <Icon name="chevron-down" size={11} />
        </>
      }
    >
      {(close) => (
        <>
          {MODES.map((mode) => {
            const selected = mode.kind === settings.kind;
            return (
              <button
                key={mode.kind}
                type="button"
                className={selected ? "menu-item is-selected" : "menu-item"}
                role="menuitemradio"
                aria-checked={selected}
                aria-label={mode.label}
                onClick={() => {
                  onSelect(mode.kind);
                  close();
                }}
              >
                <Icon name={mode.icon} size={18} />
                <span>
                  <strong>{mode.name}</strong>
                  <small>{mode.describe(settings)}</small>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className="menu-item menu-item--last"
            role="menuitem"
            onClick={() => {
              close();
              onOpenSettings();
            }}
          >
            <Icon name="target" size={18} />
            <span>Ustaw czas i cel</span>
            <kbd>T</kbd>
          </button>
        </>
      )}
    </MenuButton>
  );
});
