import type { CSSProperties } from "react";
import {
  COMPANIONS,
  isOutfitUnlocked,
  OUTFITS,
  type CompanionDefinition,
} from "../../lib/companion";
import { EGGS, type Keepsakes } from "../../lib/keepsakes";
import { pluralPl } from "../../lib/format";
import { MAX_COMPANION_NAME } from "../../lib/preferences";
import type { Preferences } from "../../types";
import { CompanionFigure } from "../companion/CompanionFigure";
import { EggFigure } from "../scene/EggFigure";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { Toggle } from "../ui/Toggle";

interface CompanionPanelProps {
  open: boolean;
  preferences: Preferences;
  /** All the focus ever recorded; it unlocks outfits. */
  totalFocusSeconds: number;
  keepsakes: Keepsakes;
  onPreferences: (patch: Partial<Preferences>) => void;
  onClose: () => void;
}

export default function CompanionPanel({
  open,
  preferences,
  totalFocusSeconds,
  keepsakes,
  onPreferences,
  onClose,
}: CompanionPanelProps) {
  const { companion, companionOutfit } = preferences;
  const hours = Math.floor(totalFocusSeconds / 3600);
  const isKnown = ({ secret }: CompanionDefinition) =>
    !secret || keepsakes.eggs.length > 0;

  const animal = (
    id: Preferences["companion"],
    name: string,
    picture: React.ReactNode,
    locked = false,
  ) => (
    <label
      key={id}
      className={locked ? "pet-option is-locked" : "pet-option"}
      data-tip={locked ? "Pojawi się, gdy znajdziesz pierwszą pisankę" : undefined}
    >
      <input
        type="radio"
        name="companion"
        className="sr-only"
        aria-label={name}
        checked={companion === id}
        disabled={locked}
        onChange={() => onPreferences({ companion: id })}
      />
      <span className="pet-option-stage">{picture}</span>
      <span aria-hidden="true">{locked ? "???" : name}</span>
    </label>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="dialog"
      className="companion-panel"
      label="Towarzysz"
      title="Towarzysz"
      closeLabel="Zamknij panel towarzysza"
    >
      <div className="sheet-body">
        <fieldset className="settings-group">
          <legend className="sr-only">Kto Ci towarzyszy</legend>
          <div className="pet-grid">
            {COMPANIONS.map((definition) =>
              animal(
                definition.id,
                definition.name,
                <CompanionFigure
                  kind={definition.id}
                  mood="idle"
                  eyes="open"
                  outfit={companion === definition.id ? companionOutfit : "none"}
                  hat={null}
                />,
                !isKnown(definition),
              ),
            )}
            {animal("none", "Nikt", <Icon name="close" size={18} />)}
          </div>
          {companion === "none" ? null : (
            <input
              type="text"
              className="field"
              value={preferences.companionName}
              placeholder="Nadaj imię"
              aria-label="Imię towarzysza"
              maxLength={MAX_COMPANION_NAME}
              onChange={(event) =>
                onPreferences({ companionName: event.target.value })
              }
            />
          )}
        </fieldset>

        {companion === "none" ? null : (
          <fieldset className="settings-group">
            <legend>Strój</legend>
            <div className="outfits">
              {OUTFITS.map(({ id, name, hours: needed }) => {
                const unlocked = isOutfitUnlocked(id, totalFocusSeconds);
                return (
                  <button
                    key={id}
                    type="button"
                    className={companionOutfit === id ? "chip is-active" : "chip"}
                    aria-pressed={companionOutfit === id}
                    disabled={!unlocked}
                    data-tip={
                      unlocked
                        ? undefined
                        : `Po ${needed} ${pluralPl(needed, "godzinie", "godzinach", "godzinach")} skupienia (masz ${hours})`
                    }
                    onClick={() => onPreferences({ companionOutfit: id })}
                  >
                    {unlocked ? null : <Icon name="lock" size={12} />}
                    {name}
                    {unlocked ? null : <small>{needed} h</small>}
                  </button>
                );
              })}
            </div>
            <Toggle
              label="Odzywa się od czasu do czasu"
              checked={preferences.companionTalks}
              onChange={(companionTalks) => onPreferences({ companionTalks })}
            />
            <Toggle
              label="Świętuje wyjątkowe dni"
              checked={preferences.seasonal}
              onChange={(seasonal) => onPreferences({ seasonal })}
            />
          </fieldset>
        )}

        <section className="settings-group keepsakes">
          <h3>Znaleziska</h3>
          <ul className="egg-shelf" aria-label="Kolekcja pisanek">
            {EGGS.map(({ id, name }, index) => {
              const found = keepsakes.eggs.includes(id);
              return (
                <li
                  key={id}
                  className={found ? "" : "is-missing"}
                  style={{ "--index": index } as CSSProperties}
                  aria-label={found ? name : "Jeszcze nieznaleziona"}
                  data-tip={found ? name : undefined}
                >
                  <EggFigure id={id} />
                </li>
              );
            })}
          </ul>
          <p className="panel-note">
            {keepsakes.eggs.length === EGGS.length
              ? "Masz wszystkie pisanki!"
              : "Codziennie jedna pisanka chowa się na wzgórzach."}
            {keepsakes.stars > 0
              ? ` Złapane gwiazdy: ${keepsakes.stars}.`
              : ""}
            {keepsakes.pets > 0 ? ` Głaski: ${keepsakes.pets}.` : ""}
          </p>
        </section>
      </div>
    </Sheet>
  );
}
