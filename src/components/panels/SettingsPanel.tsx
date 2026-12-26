import type { CSSProperties } from "react";
import { formatFocusDuration } from "../../lib/analytics";
import { canAutostart } from "../../lib/autostart";
import { MINI_SIZES, WINDOW_CORNERS } from "../../lib/miniWindow";
import type { CueKind } from "../../lib/phaseCues";
import { MIN_MINI_OPACITY } from "../../lib/preferences";
import { THEMES, type ThemePalette } from "../../lib/themes";
import type {
  MiniSize,
  Preferences,
  ThemeChoice,
  TimerSettings,
} from "../../types";
import { GeminiApiKeySection } from "../settings/GeminiApiKeySection";
import { Sheet } from "../ui/Sheet";
import { Toggle } from "../ui/Toggle";

type TimerToggle = "phaseSoundEnabled" | "pauseWhenMusicPaused";

interface SettingsPanelProps {
  open: boolean;
  preferences: Preferences;
  timerSettings: TimerSettings;
  dailyGoalMinutes: number;
  onPreferences: (patch: Partial<Preferences>) => void;
  onTimerSettings: (settings: TimerSettings) => void;
  onPlayCue?: (kind: CueKind) => void;
  onDailyGoal: (minutes: number) => void;
  onClose: () => void;
}

const MIN_GOAL = 30;
const MAX_GOAL = 480;

const SESSION_TOGGLES: Array<{ key: TimerToggle; label: string }> = [
  { key: "pauseWhenMusicPaused", label: "Zatrzymuj czas razem z muzyką" },
  { key: "phaseSoundEnabled", label: "Dźwięk startu, przerwy i końca" },
];

const CHIME_SAMPLES: Array<{ kind: CueKind; label: string }> = [
  { kind: "work", label: "Start" },
  { kind: "break", label: "Przerwa" },
  { kind: "complete", label: "Koniec" },
];

const SIZE_NOTES: Record<MiniSize, string> = {
  large: "Zegar, cel i muzyka",
  small: "Zegar i jedna linijka",
  pill: "Sam zegar",
};

/** A tiny version of the real landscape, painted with the theme's colours. */
function ThemeSwatch({ palette, split }: { palette: ThemePalette; split?: ThemePalette }) {
  const [top, , horizon] = palette.sky;
  return (
    <svg className="theme-swatch" viewBox="0 0 72 46" aria-hidden="true">
      <defs>
        <linearGradient id={`swatch-${top.slice(1)}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={horizon} />
        </linearGradient>
      </defs>
      <rect width="72" height="46" fill={`url(#swatch-${top.slice(1)})`} />
      <circle cx="50" cy="16" r="5" fill={palette.sun} />
      <path d="M0 30Q18 20 38 28T72 26V46H0Z" fill={palette.hills[1]} />
      <path d="M0 38Q22 30 44 37T72 35V46H0Z" fill={palette.hills[3]} />
      {split ? (
        <>
          <path d="M72 0V46H18Z" fill={split.sky[1]} />
          <path d="M42.5 25.1Q58 23 72 27V46H18Z" fill={split.hills[2]} />
        </>
      ) : null}
    </svg>
  );
}

export default function SettingsPanel({
  open,
  preferences,
  timerSettings,
  dailyGoalMinutes,
  onPreferences,
  onTimerSettings,
  onPlayCue,
  onDailyGoal,
  onClose,
}: SettingsPanelProps) {
  const goal = Math.min(MAX_GOAL, Math.max(MIN_GOAL, dailyGoalMinutes));
  const morning = THEMES.find(({ id }) => id === "morning")!;
  const night = THEMES.find(({ id }) => id === "night")!;

  const themeOption = (id: ThemeChoice, name: string, swatch: React.ReactNode) => (
    <label key={id} className="theme-option">
      <input
        type="radio"
        name="theme"
        className="sr-only"
        checked={preferences.theme === id}
        onChange={() => onPreferences({ theme: id })}
      />
      {swatch}
      <span>{name}</span>
    </label>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="dialog"
      className="settings-panel"
      label="Ustawienia"
      title="Ustawienia"
      closeLabel="Zamknij ustawienia"
    >
      <div className="sheet-body">
        <fieldset className="settings-group">
          <legend>Okienko w rogu</legend>
          <div className="window-picker">
            <div className="screen" role="radiogroup" aria-label="Miejsce okienka">
              {WINDOW_CORNERS.map(({ id, name }) => (
                <label key={id} className={`screen-corner is-${id}`} data-tip={name}>
                  <input
                    type="radio"
                    name="corner"
                    className="sr-only"
                    aria-label={name}
                    checked={preferences.miniCorner === id}
                    onChange={() => onPreferences({ miniCorner: id })}
                  />
                  <span className={`screen-window is-${preferences.miniSize}`} />
                </label>
              ))}
            </div>
            <div className="size-options" role="radiogroup" aria-label="Rozmiar okienka">
              {MINI_SIZES.map(({ id, name }) => (
                <label key={id} className="size-option">
                  <input
                    type="radio"
                    name="size"
                    className="sr-only"
                    checked={preferences.miniSize === id}
                    onChange={() => onPreferences({ miniSize: id })}
                  />
                  <span>{name}</span>
                  <small>{SIZE_NOTES[id]}</small>
                </label>
              ))}
            </div>
          </div>
          <Toggle
            label="Przyciągaj do najbliższego rogu"
            checked={preferences.miniSnap}
            onChange={(miniSnap) => onPreferences({ miniSnap })}
          />
          <Toggle
            label="Odstęp od krawędzi ekranu"
            checked={preferences.miniGap}
            onChange={(miniGap) => onPreferences({ miniGap })}
          />
          <PercentSlider
            label="Widoczność, gdy pracujesz obok"
            min={MIN_MINI_OPACITY}
            value={preferences.miniOpacity}
            onChange={(miniOpacity) => onPreferences({ miniOpacity })}
          />
          {canAutostart() ? (
            <Toggle
              label="Uruchamiaj razem z Windows"
              checked={preferences.autostart}
              onChange={(autostart) => onPreferences({ autostart })}
            />
          ) : null}
        </fieldset>

        <fieldset className="settings-group">
          <legend>Wygląd</legend>
          <div className="theme-grid">
            {THEMES.map(({ id, name, palette }) =>
              id === "cover"
                ? null
                : themeOption(id, name, <ThemeSwatch palette={palette} />),
            )}
            {themeOption(
              "cover",
              "Z okładki",
              <span className="theme-swatch theme-swatch--cover" aria-hidden="true" />,
            )}
            {themeOption(
              "auto",
              "Pora dnia",
              <ThemeSwatch palette={morning.palette} split={night.palette} />,
            )}
          </div>
          <Toggle
            label="Ruchoma mgła w tle"
            checked={preferences.backgroundMotion}
            onChange={(backgroundMotion) => onPreferences({ backgroundMotion })}
          />
          <Toggle
            label="Przygaszaj interfejs, gdy gra muzyka"
            checked={preferences.dimWhenIdle}
            onChange={(dimWhenIdle) => onPreferences({ dimWhenIdle })}
          />
        </fieldset>

        <fieldset className="settings-group">
          <legend>Sesja</legend>
          {SESSION_TOGGLES.map(({ key, label }) => (
            <Toggle
              key={key}
              label={label}
              checked={timerSettings[key]}
              onChange={(checked) =>
                onTimerSettings({ ...timerSettings, [key]: checked })
              }
            />
          ))}
          <div className="sample-row" role="group" aria-label="Posłuchaj dźwięków">
            <span>Posłuchaj</span>
            {CHIME_SAMPLES.map(({ kind, label }) => (
              <button
                key={kind}
                type="button"
                className="chip"
                disabled={!timerSettings.phaseSoundEnabled}
                onClick={() => onPlayCue?.(kind)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="slider-row">
            <span>Dzienny cel</span>
            <strong>{formatFocusDuration(goal * 60)}</strong>
            <input
              type="range"
              className="range"
              min={MIN_GOAL}
              max={MAX_GOAL}
              step={30}
              value={goal}
              style={
                {
                  "--fill": `${((goal - MIN_GOAL) / (MAX_GOAL - MIN_GOAL)) * 100}%`,
                } as CSSProperties
              }
              aria-valuetext={formatFocusDuration(goal * 60)}
              onChange={(event) => onDailyGoal(Number(event.target.value))}
            />
          </label>
        </fieldset>

        <fieldset className="settings-group">
          <legend>Sztuczna inteligencja</legend>
          <GeminiApiKeySection />
        </fieldset>
      </div>
    </Sheet>
  );
}

function PercentSlider({
  label,
  min,
  value,
  onChange,
}: {
  label: string;
  min: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const percent = `${Math.round(value * 100)}%`;
  return (
    <label className="slider-row">
      <span>{label}</span>
      <strong>{percent}</strong>
      <input
        type="range"
        className="range"
        min={min}
        max={1}
        step={0.05}
        value={value}
        style={{ "--fill": `${((value - min) / (1 - min)) * 100}%` } as CSSProperties}
        aria-valuetext={percent}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
