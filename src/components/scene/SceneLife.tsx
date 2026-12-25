import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { useCompanion } from "../../hooks/useCompanion";
import { useViewport } from "../../hooks/useViewport";
import { companionSpot, type Perch } from "../../lib/companionSpot";
import { eggSpot } from "../../lib/eggSpot";
import { collectEgg, hiddenEgg, type Keepsakes } from "../../lib/keepsakes";
import { miniSizeBox, type WindowView } from "../../lib/miniWindow";
import type { Occasion } from "../../lib/occasions";
import type { TerrainKind } from "../../lib/themes";
import { onWindowCue } from "../../lib/window";
import type { MiniGoal, Preferences, TimerPhase } from "../../types";
import { Companion } from "../companion/Companion";
import { Surprises } from "./Surprises";

/** Widest speech bubble and its margin (see `.pet-bubble`). */
const BUBBLE_ROOM = 190;

interface SceneLifeProps {
  view: WindowView;
  terrain: TerrainKind;
  /** The sky shows stars, so one may fall. */
  starry: boolean;
  preferences: Preferences;
  /** Local date; there is one egg a day. */
  day: string;
  lateNight: boolean;
  occasion: Occasion | null;
  isPlaying: boolean;
  phase: TimerPhase | null;
  miniGoals: MiniGoal[];
  /** A list covers the middle of the scene: subtasks or ideas for a break. */
  listShown: boolean;
  dailyGoalReached: boolean;
  perch: Perch | null;
  keepsakes: Keepsakes;
  onKeepsakes: (change: (current: Keepsakes) => Keepsakes) => void;
}

/**
 * Everything alive in the landscape: the companion and things to find.
 *
 * PERF: remarks and reactions change state in here, so the player around it
 * does not render when the companion blinks.
 */
export const SceneLife = memo(function SceneLife({
  view,
  terrain,
  starry,
  preferences,
  day,
  lateNight,
  occasion,
  isPlaying,
  phase,
  miniGoals,
  listShown,
  dailyGoalReached,
  perch,
  keepsakes,
  onKeepsakes,
}: SceneLifeProps) {
  const viewport = useViewport();
  const compact = view === "small" || view === "pill";
  const scene = useMemo(
    () => (view === "small" ? miniSizeBox("small", true) : viewport),
    [view, viewport],
  );

  const kind = preferences.companion;
  const egg = useMemo(() => hiddenEgg(keepsakes, day), [day, keepsakes]);
  const [firstStarFound, setFirstStarFound] = useState(false);
  const starWaiting = occasion?.star === true && !firstStarFound && !compact;
  const life = useCompanion({
    kind,
    talks: preferences.companionTalks,
    occasion,
    isPlaying,
    phase,
    miniGoals,
    dailyGoalReached,
    eggHidden: egg !== null && !compact,
    starWaiting,
  });
  const { notice, pet } = life;

  useEffect(() => onWindowCue(({ kind: cue }) => notice(cue)), [notice]);

  const petAndCount = useCallback(() => {
    pet();
    onKeepsakes((current) => ({ ...current, pets: current.pets + 1 }));
  }, [onKeepsakes, pet]);
  const companionLife = useMemo(
    () => ({ ...life, pet: petAndCount }),
    // The object itself is new on every render; its parts are not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [life.beat, life.line, life.mood, life.reaction, petAndCount],
  );

  /* ---- Things to find -------------------------------------------------- */

  const [finds, setFinds] = useState(0);
  const handleEgg = useCallback(() => {
    onKeepsakes((current) => collectEgg(current, day));
    setFinds((count) => count + 1);
    notice("egg-found");
  }, [day, notice, onKeepsakes]);
  const catchStar = useCallback(() => {
    onKeepsakes((current) => ({ ...current, stars: current.stars + 1 }));
    notice("star");
  }, [notice, onKeepsakes]);

  // A flurry at the start and with every change of phase, not all day long.
  const snowy = occasion?.snow === true;
  const [flurries, setFlurries] = useState(0);
  useEffect(() => {
    if (snowy) setFlurries((count) => count + 1);
  }, [phase, snowy]);

  const handleFirstStar = useCallback(() => {
    setFirstStarFound(true);
    setFlurries((count) => count + 1);
    setFinds((count) => count + 1);
    catchStar();
  }, [catchStar]);

  const spot = useMemo(
    () => companionSpot(view, terrain, scene, perch),
    [perch, scene, terrain, view],
  );
  const hasCompanion = kind !== "none";
  const eggPlace = useMemo(
    () =>
      egg &&
      eggSpot(egg, view, terrain, scene, listShown, hasCompanion ? spot : null),
    [egg, hasCompanion, listShown, scene, spot, terrain, view],
  );
  const hat = preferences.seasonal
    ? (occasion?.hat ?? (lateNight ? "nightcap" : null))
    : null;

  return (
    <>
      {view === "pill" ? null : (
        <Surprises
          egg={egg}
          eggSpot={eggPlace}
          onEgg={handleEgg}
          starry={starry && !compact}
          onStar={catchStar}
          firstStar={starWaiting}
          onFirstStar={handleFirstStar}
          snowfall={snowy ? flurries : 0}
          celebrations={
            life.celebrations + finds + (occasion?.fireworks ? 1 : 0)
          }
        />
      )}
      {!hasCompanion ? null : (
        <Companion
          kind={kind}
          name={preferences.companionName}
          outfit={preferences.companionOutfit}
          hat={hat}
          life={companionLife}
          x={spot.x}
          bottom={spot.bottom}
          size={spot.size}
          lively={preferences.backgroundMotion}
          talkative={view !== "pill"}
          speaksRight={view === "full" && scene.width - spot.x > BUBBLE_ROOM}
        />
      )}
    </>
  );
});
