import { memo, useEffect, useRef, useState } from "react";
import {
  type TimerKind,
  type TimerSettings as TimerSettingsState,
  type TimerUnit,
} from "../../types";
import {
  generateMiniGoalsDetailed,
  hasGeminiConfiguration,
} from "../../lib/gemini";
import {
  createMiniGoals,
  normalizeGoal,
  normalizeTimerSettings,
} from "../../lib/timer";
import type { MiniGoal } from "../../types";
import { Sheet } from "../ui/Sheet";
import { TimerTypeTabs } from "./timer/TimerTypeTabs";
import { TimerDurationControls } from "./timer/TimerDurationControls";
import { TimerGoalSection } from "./timer/TimerGoalSection";

interface TimerSettingsProps {
  open: boolean;
  settings: TimerSettingsState;
  initialFocus?: "goal" | "subtask";
  onClose: () => void;
  onChange: (settings: TimerSettingsState) => void;
}

const TIMER_PRESETS = [25, 45, 90] as const;

export const TimerSettings = memo(function TimerSettings({
  open,
  settings: activeSettings,
  initialFocus,
  onClose,
  onChange,
}: TimerSettingsProps) {
  const [draftSettings, setDraftSettings] = useState(activeSettings);
  const settings = draftSettings;
  const [customAmount, setCustomAmount] = useState("");
  const [customUnit, setCustomUnit] = useState<TimerUnit>("min");
  const [goalDraft, setGoalDraft] = useState(activeSettings.goal);
  const [goalError, setGoalError] = useState("");
  const [miniGoals, setMiniGoals] = useState<MiniGoal[]>([]);
  const [miniGoalsLoading, setMiniGoalsLoading] = useState(false);
  const [miniGoalsError, setMiniGoalsError] = useState("");
  const [clarificationQuestion, setClarificationQuestion] = useState("");
  const [clarificationAnswer, setClarificationAnswer] = useState("");
  const [needsKey, setNeedsKey] = useState(false);
  const goalInputRef = useRef<HTMLTextAreaElement | null>(null);
  const miniGoalsRequestRef = useRef<AbortController | null>(null);
  const miniGoalsRequestIdRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    if (settings.kind !== "timer") {
      setCustomAmount("");
      setCustomUnit("min");
      return;
    }
    const minutes = settings.durationMinutes ?? 60;
    if (TIMER_PRESETS.includes(minutes as (typeof TIMER_PRESETS)[number])) {
      setCustomUnit("min");
      setCustomAmount("");
      return;
    }
    const unit: TimerUnit = minutes >= 60 && minutes % 60 === 0 ? "hr" : "min";
    setCustomUnit(unit);
    setCustomAmount(String(unit === "hr" ? minutes / 60 : minutes));
  }, [open, settings.kind, settings.durationMinutes]);

  useEffect(() => {
    if (!open) return;
    if (activeSettings.kind === "infinite" && initialFocus === "goal") {
      setDraftSettings({
        ...activeSettings,
        kind: "intervals",
        durationMinutes: 25,
        workDurationMinutes: 25,
        breakDurationMinutes: 5,
      });
    } else {
      setDraftSettings(activeSettings);
    }
    setGoalDraft(activeSettings.goal);
    setGoalError("");
    setMiniGoals(activeSettings.miniGoals.map((miniGoal) => ({ ...miniGoal })));
    setMiniGoalsError("");
    setNeedsKey(false);
    setClarificationQuestion("");
    setClarificationAnswer("");
  }, [open, activeSettings, initialFocus]);

  useEffect(
    () => () => {
      miniGoalsRequestRef.current?.abort();
    },
    [],
  );

  const requireGoal = (): string | null => {
    const goal = normalizeGoal(goalDraft);
    if (!goal) {
      setGoalError("Najpierw wpisz cel tej sesji.");
      window.setTimeout(() => goalInputRef.current?.focus(), 0);
      return null;
    }
    setGoalDraft(goal);
    setGoalError("");
    return goal;
  };

  const cancelMiniGoals = () => {
    miniGoalsRequestIdRef.current += 1;
    miniGoalsRequestRef.current?.abort();
    miniGoalsRequestRef.current = null;
    setMiniGoalsLoading(false);
  };

  useEffect(() => {
    if (open) return;
    miniGoalsRequestIdRef.current += 1;
    miniGoalsRequestRef.current?.abort();
    miniGoalsRequestRef.current = null;
    setMiniGoalsLoading(false);
  }, [open]);

  const requestMiniGoals = async (answer = "") => {
    const goal = requireGoal();
    if (!goal) return;
    if (!hasGeminiConfiguration()) {
      setNeedsKey(true);
      return;
    }

    cancelMiniGoals();
    const requestId = miniGoalsRequestIdRef.current;
    const controller = new AbortController();
    miniGoalsRequestRef.current = controller;
    setMiniGoals([]);
    setMiniGoalsError("");
    setMiniGoalsLoading(true);

    try {
      const generated = await generateMiniGoalsDetailed(
        goal,
        {
          kind: settings.kind === "intervals" ? "intervals" : "timer",
          workDurationMinutes:
            settings.kind === "intervals"
              ? settings.workDurationMinutes
              : settings.durationMinutes ?? 60,
          breakDurationMinutes:
            settings.kind === "intervals"
              ? settings.breakDurationMinutes
              : null,
          userAboutMe: settings.userAboutMe,
        },
        controller.signal,
        answer,
      );
      if (
        controller.signal.aborted ||
        requestId !== miniGoalsRequestIdRef.current
      ) {
        return;
      }
      if (generated.miniGoals.length === 0) {
        if (generated.clarifyingQuestion) {
          setClarificationQuestion(generated.clarifyingQuestion);
          setMiniGoalsError("");
          return;
        }
        setMiniGoalsError(
          "Gemini nie zaproponował podzadań. Spróbuj opisać cel dokładniej.",
        );
        return;
      }
      const finalGoal = generated.improvedGoal || goal;
      if (generated.improvedGoal) {
        setGoalDraft(generated.improvedGoal);
      }
      const generatedMiniGoals = createMiniGoals(generated.miniGoals);
      setClarificationQuestion("");
      setClarificationAnswer("");
      setMiniGoals(generatedMiniGoals);
      setDraftSettings((current) => ({
        ...current,
        goal: finalGoal,
        miniGoals: generatedMiniGoals,
      }));
    } catch {
      if (
        controller.signal.aborted ||
        requestId !== miniGoalsRequestIdRef.current
      ) {
        return;
      }
      setMiniGoalsError("Nie udało się połączyć z Gemini. Spróbuj ponownie.");
    } finally {
      if (requestId === miniGoalsRequestIdRef.current) {
        setMiniGoalsLoading(false);
        miniGoalsRequestRef.current = null;
      }
    }
  };

  const commitFiniteSettings = (next: TimerSettingsState): void => {
    setClarificationQuestion("");
    setClarificationAnswer("");
    setDraftSettings({
      ...next,
      goal: normalizeGoal(goalDraft) || next.goal,
      miniGoals,
    });
  };

  const commitGoalDraft = () => {
    if (settings.kind === "infinite") {
      setGoalDraft(normalizeGoal(goalDraft));
      setGoalError("");
      return;
    }
    const goal = requireGoal();
    if (!goal) return;
    setDraftSettings({ ...settings, goal, miniGoals });
  };

  const handleDraftMiniGoalsChange = (next: MiniGoal[]) => {
    setMiniGoals(next);
    setDraftSettings((current) => ({
      ...current,
      miniGoals: next,
    }));
  };

  const handleClose = () => {
    cancelMiniGoals();
    setGoalError("");
    onClose();
  };

  const handleApply = () => {
    let effectiveSettings = settings;
    if (settings.kind === "infinite" && goalDraft.trim()) {
      effectiveSettings = {
        ...settings,
        kind: "intervals",
        durationMinutes: 25,
        workDurationMinutes: 25,
        breakDurationMinutes: 5,
      };
    }
    const goal = effectiveSettings.kind === "infinite" ? "" : requireGoal();
    if (effectiveSettings.kind !== "infinite" && !goal) return;
    const next = normalizeTimerSettings({
      ...effectiveSettings,
      goal,
      miniGoals: effectiveSettings.kind === "infinite" ? [] : miniGoals,
    });
    onChange(next);
    onClose();
  };

  const chooseKind = (kind: TimerKind) => {
    if (kind === "infinite") {
      cancelMiniGoals();
      setMiniGoals([]);
      setMiniGoalsError("");
      setClarificationQuestion("");
      setClarificationAnswer("");
      setGoalDraft("");
      setGoalError("");
      setDraftSettings({
        ...settings,
        kind,
        durationMinutes: null,
        goal: "",
        miniGoals: [],
      });
      return;
    }

    if (kind === "intervals") {
      const workDurationMinutes =
        settings.kind === "intervals"
          ? settings.workDurationMinutes
          : settings.durationMinutes ?? 25;
      const breakDurationMinutes =
        settings.kind === "intervals"
          ? settings.breakDurationMinutes
          : 5;
      commitFiniteSettings({
        ...settings,
        kind,
        durationMinutes: workDurationMinutes,
        workDurationMinutes,
        breakDurationMinutes,
      });
      return;
    }

    const fallback =
      settings.kind === "intervals"
        ? settings.workDurationMinutes
        : 45;
    commitFiniteSettings({
      ...settings,
      kind,
      durationMinutes:
        settings.kind === kind && settings.durationMinutes !== null
          ? settings.durationMinutes
          : fallback,
    });
  };

  const choosePreset = (minutes: number) => {
    commitFiniteSettings({
      ...settings,
      kind: "timer",
      durationMinutes: minutes,
    });
  };

  const chooseIntervalPreset = (
    type: "work" | "break",
    minutes: number,
  ) => {
    commitFiniteSettings({
      ...settings,
      kind: "intervals",
      durationMinutes:
        type === "work" ? minutes : settings.workDurationMinutes,
      workDurationMinutes:
        type === "work" ? minutes : settings.workDurationMinutes,
      breakDurationMinutes:
        type === "break" ? minutes : settings.breakDurationMinutes,
    });
  };

  const applyCustom = () => {
    if (settings.kind !== "timer") return;
    const amount = Number(customAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;

    commitFiniteSettings({
      ...settings,
      kind: "timer",
      durationMinutes: customUnit === "hr" ? amount * 60 : amount,
    });
  };

  const title =
    settings.kind === "infinite"
      ? "Infinite"
      : settings.kind === "intervals"
        ? "Intervals"
        : "Timer";

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      variant="dialog"
      id="timer-settings-dialog"
      className="timer-settings"
      label="Ustaw sesję"
      title="Ustaw sesję"
      closeLabel="Close timer settings"
      getInitialFocus={() =>
        initialFocus === "subtask"
          ? (document.querySelector<HTMLInputElement>(
              "#timer-settings-dialog .mini-goal-add-input",
            ) ?? goalInputRef.current)
          : initialFocus === "goal"
            ? goalInputRef.current
            : null
      }
    >
      <div className="sheet-body">
        <TimerGoalSection
          settings={settings}
          goalDraft={goalDraft}
          goalError={goalError}
          miniGoals={miniGoals}
          miniGoalsLoading={miniGoalsLoading}
          miniGoalsError={miniGoalsError}
          needsKey={needsKey}
          clarificationQuestion={clarificationQuestion}
          clarificationAnswer={clarificationAnswer}
          goalInputRef={goalInputRef}
          onGoalChange={(nextGoal) => {
            setMiniGoalsError("");
            setClarificationQuestion("");
            setClarificationAnswer("");
            setGoalDraft(nextGoal);
            setDraftSettings((current) => ({
              ...current,
              goal: normalizeGoal(nextGoal),
            }));
            if (nextGoal.trim()) setGoalError("");
          }}
          onGoalCommit={commitGoalDraft}
          onRequestMiniGoals={requestMiniGoals}
          onClarificationAnswerChange={setClarificationAnswer}
          onMiniGoalsChange={handleDraftMiniGoalsChange}
          onKeySaved={() => setNeedsKey(false)}
        />

        <TimerTypeTabs kind={settings.kind} onChooseKind={chooseKind} />
        <h2 className="sr-only">{title}</h2>

        <TimerDurationControls
          settings={settings}
          customAmount={customAmount}
          customUnit={customUnit}
          onCustomAmountChange={setCustomAmount}
          onCustomUnitChange={setCustomUnit}
          onChoosePreset={choosePreset}
          onChooseIntervalPreset={chooseIntervalPreset}
          onApplyCustom={applyCustom}
        />
      </div>

      <footer className="sheet-footer">
        <button
          type="button"
          className="btn"
          aria-label="Cancel timer settings"
          onClick={handleClose}
        >
          Anuluj
        </button>
        <button
          type="button"
          className="btn btn--primary"
          aria-label="Apply timer settings"
          onClick={handleApply}
        >
          Zastosuj
        </button>
      </footer>
    </Sheet>
  );
}, (previous, next) => {
  if (previous.open !== next.open) return false;
  if (!previous.open) return true;
  if (previous.initialFocus !== next.initialFocus) return false;
  return (
    previous.settings === next.settings &&
    previous.onClose === next.onClose &&
    previous.onChange === next.onChange
  );
});
