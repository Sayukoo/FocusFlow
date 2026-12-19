import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from "framer-motion";
import {
  useEffect,
  memo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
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
  MIN_GOAL_LENGTH,
  normalizeGoal,
  normalizeTimerSettings,
} from "../../lib/timer";
import { shouldIgnoreEscape } from "../../lib/dom";
import type { MiniGoal } from "../../types";
import { Icon } from "../ui/Icon";
import { KaTeXTooltip } from "../ui/KaTeXTooltip";
import { TimerTypeTabs } from "./timer/TimerTypeTabs";
import { TimerDurationControls } from "./timer/TimerDurationControls";
import { TimerGoalSection } from "./timer/TimerGoalSection";
import { GeminiApiKeySection } from "./GeminiApiKeySection";

interface TimerSettingsProps {
  open: boolean;
  settings: TimerSettingsState;
  /** Hide the type tabs and duration grid — used when a preset (e.g. the
   * 25/5 quick-start button) already decided those and only the goal is
   * left to fill in. */
  compact?: boolean;
  initialFocus?: "goal" | "subtask";
  onClose: () => void;
  onChange: (settings: TimerSettingsState) => void;
}

const TIMER_PRESETS = [25, 45, 90] as const;
const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export const TimerSettings = memo(function TimerSettings({
  open,
  settings: activeSettings,
  compact = false,
  initialFocus,
  onClose,
  onChange,
}: TimerSettingsProps) {
  const [draftSettings, setDraftSettings] = useState(activeSettings);
  const settings = draftSettings;
  const [customAmount, setCustomAmount] = useState("");
  const [customUnit, setCustomUnit] = useState<TimerUnit>("min");
  const [customError, setCustomError] = useState("");
  const [goalDraft, setGoalDraft] = useState(activeSettings.goal);
  const [goalError, setGoalError] = useState("");
  const [miniGoals, setMiniGoals] = useState<MiniGoal[]>([]);
  const [miniGoalsLoading, setMiniGoalsLoading] = useState(false);
  const [miniGoalsError, setMiniGoalsError] = useState("");
  const [clarificationQuestion, setClarificationQuestion] = useState("");
  const [clarificationAnswer, setClarificationAnswer] = useState("");
  const shouldReduceMotion = useReducedMotion() ?? false;
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const goalInputRef = useRef<HTMLTextAreaElement | null>(null);
  const miniGoalsRequestRef = useRef<AbortController | null>(null);
  const miniGoalsRequestIdRef = useRef(0);
  const dialogRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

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

  // Only (re)seed the draft when the dialog actually OPENS. Keying this on the
  // `activeSettings` object identity re-ran it on every parent render — e.g.
  // when a session completes/reset behind the overlay — silently replacing
  // everything the user had typed since opening the dialog.
  const wasOpenRef = useRef(false);
  /** True only while the user has explicitly clicked the "Nieskończony" tab
   *  during this dialog session. See `handleApply`. */
  const explicitInfiniteRef = useRef(false);
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      explicitInfiniteRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    explicitInfiniteRef.current = false;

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
    setClarificationQuestion("");
    setClarificationAnswer("");
    // `activeSettings` / `initialFocus` intentionally omitted: the dialog is
    // re-seeded on open only, never while the user is typing in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(
    () => () => {
      miniGoalsRequestRef.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // A focused input/textarea claims Escape to cancel its own edit; closing
      // the dialog then would discard every other unsaved change.
      if (event.key === "Escape" && !shouldIgnoreEscape(event)) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open) return;

    const activeElement = document.activeElement;
    previousFocusRef.current =
      activeElement instanceof HTMLElement ? activeElement : null;
    const focusTimer = window.setTimeout(() => {
      if (initialFocus === "goal") {
        goalInputRef.current?.focus({ preventScroll: true });
      } else if (initialFocus === "subtask") {
        const subtaskInput = dialogRef.current?.querySelector<HTMLInputElement>(
          ".mini-goal-add-input",
        );
        if (subtaskInput) {
          subtaskInput.focus({ preventScroll: true });
        } else {
          goalInputRef.current?.focus({ preventScroll: true });
        }
      } else {
        closeButtonRef.current?.focus({ preventScroll: true });
      }
    }, 50);

    return () => window.clearTimeout(focusTimer);
  }, [open, initialFocus]);

  const restoreFocus = () => {
    const previousFocus = previousFocusRef.current;
    previousFocusRef.current = null;
    if (!previousFocus?.isConnected) return;
    previousFocus.focus({ preventScroll: true });
  };

  const handleModalKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      // A focused field may have already claimed the Escape to cancel its own
      // edit (subtask text, Gemini key). Respect that instead of closing the
      // dialog and discarding every unsaved change.
      if (event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      handleClose();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;

    const focusableElements = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    );
    if (focusableElements.length === 0) {
      event.preventDefault();
      return;
    }

    const activeIndex = focusableElements.indexOf(
      document.activeElement as HTMLElement,
    );
    const first = focusableElements[0];
    const last = focusableElements[focusableElements.length - 1];

    if (activeIndex === -1 || (event.shiftKey && activeIndex === 0)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (!event.shiftKey && activeIndex === focusableElements.length - 1) {
      event.preventDefault();
      first.focus();
    }
  };

  const requireGoal = (): string | null => {
    const goal = normalizeGoal(goalDraft);
    if (goal.length < MIN_GOAL_LENGTH) {
      setGoalError(`Wpisz cel — minimum ${MIN_GOAL_LENGTH} znaków.`);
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
          hasGeminiConfiguration()
            ? "No mini-goals returned."
            : "Gemini setup required.",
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
      setMiniGoalsError("Gemini request failed.");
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
    if (settings.kind === "infinite" && !explicitInfiniteRef.current && goalDraft.trim()) {
      effectiveSettings = {
        ...settings,
        kind: "intervals",
        durationMinutes: 25,
        workDurationMinutes: 25,
        breakDurationMinutes: 5,
      };
    }
    // A goal typed in infinite mode is promoted to a finite session above, so
    // the only "no goal" case left is a genuinely empty draft. Keep the stored
    // goal/mini-goals in that case instead of wiping the user's work.
    const goal =
      effectiveSettings.kind === "infinite"
        ? normalizeGoal(goalDraft) || settings.goal
        : requireGoal();
    if (effectiveSettings.kind !== "infinite" && !goal) return;
    const next = normalizeTimerSettings({
      ...effectiveSettings,
      goal,
      miniGoals:
        effectiveSettings.kind === "infinite" && !goalDraft.trim()
          ? miniGoals.length > 0
            ? miniGoals
            : settings.miniGoals
          : miniGoals,
    });
    onChange(next);
    onClose();
  };

  const chooseKind = (kind: TimerKind) => {
    // `handleApply` promotes a goal-bearing infinite draft to a 25/5 session,
    // which is right when the user merely typed a goal and hit Apply — but
    // wrong when they explicitly picked "Nieskończony". Record that choice
    // explicitly instead of inferring intent from the goal field's content.
    explicitInfiniteRef.current = kind === "infinite";
    if (kind === "infinite") {
      // Non-destructive: switching the timer mode must never throw away the
      // user's work goal or subtasks. They stay in the draft so switching
      // back to Interwały/Minutnik restores the exact previous session.
      cancelMiniGoals();
      setMiniGoalsError("");
      setClarificationQuestion("");
      setClarificationAnswer("");
      setGoalError("");
      setDraftSettings({
        ...settings,
        kind,
        durationMinutes: null,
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
    // parseFloat, not Number: a native number input can hand us values like
    // "12abc" (Number → NaN) or "" (Number → 0).
    const amount = Number.parseFloat(customAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setCustomError("Podaj poprawną liczbę minut lub godzin.");
      return;
    }
    const minutes = customUnit === "hr" ? amount * 60 : amount;
    if (minutes < 1 || minutes > 24 * 60) {
      setCustomError("Czas sesji musi mieścić się w zakresie 1 min – 24 godz.");
      return;
    }
    setCustomError("");
    commitFiniteSettings({
      ...settings,
      kind: "timer",
      durationMinutes: Math.round(minutes),
    });
  };

  const backdropTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.24, ease: "easeOut" as const };
  const panelTransition = shouldReduceMotion
    ? { duration: 0 }
    : {
        type: "spring" as const,
        stiffness: 380,
        damping: 32,
        mass: 0.72,
      };

  return (
    <AnimatePresence initial={false} onExitComplete={restoreFocus}>
      {open ? (
        <motion.div
          key="timer-settings"
          className="timer-settings-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={backdropTransition}
        >
          <motion.button
            type="button"
            className="timer-settings-backdrop"
            aria-label="Close timer settings"
            tabIndex={-1}
            onClick={handleClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={backdropTransition}
          />
          <motion.section
            ref={dialogRef}
            id="timer-settings-dialog"
            className="timer-settings-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="timer-settings-title"
            aria-describedby="timer-settings-description"
            tabIndex={-1}
            onKeyDown={handleModalKeyDown}
            initial={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 0, y: 18, scale: 0.96 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.98 }
            }
            transition={panelTransition}
            layout={!shouldReduceMotion}
          >
            <div className="timer-settings-atmosphere" aria-hidden="true" />
            <div className="timer-settings-close-wrap">
              <KaTeXTooltip formula="\text{Close timer settings}">
                <button
                  ref={closeButtonRef}
                  type="button"
                  className="icon-btn ghost timer-settings-close"
                  aria-label="Close timer settings"
                  onClick={handleClose}
                >
                  <Icon name="close" />
                </button>
              </KaTeXTooltip>
            </div>
            <header className="timer-settings-header">
              <span id="timer-settings-title" className="timer-settings-title">
                Timer Settings
              </span>
            </header>

            <motion.div
              className="timer-settings-body"
              layout={!shouldReduceMotion}
            >
              <TimerGoalSection
                settings={settings}
                goalDraft={goalDraft}
                goalError={goalError}
                miniGoals={miniGoals}
                miniGoalsLoading={miniGoalsLoading}
                miniGoalsError={miniGoalsError}
                clarificationQuestion={clarificationQuestion}
                clarificationAnswer={clarificationAnswer}
                shouldReduceMotion={shouldReduceMotion}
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
              />

              {!compact ? (
                <>
                  <TimerTypeTabs
                    kind={settings.kind}
                    shouldReduceMotion={shouldReduceMotion}
                    onChooseKind={chooseKind}
                  />

                  <h2 className="sr-only">
                    {settings.kind === "infinite"
                      ? "Infinite"
                      : settings.kind === "intervals"
                        ? "Intervals"
                        : "Timer"}
                  </h2>
                  <p id="timer-settings-description" className="sr-only">
                    {settings.kind === "infinite"
                      ? "No end time"
                      : settings.kind === "intervals"
                        ? "Work and break cycle"
                        : "Session duration"}
                  </p>

                  <TimerDurationControls
                    settings={settings}
                    customAmount={customAmount}
                    customUnit={customUnit}
                    shouldReduceMotion={shouldReduceMotion}
                    onCustomAmountChange={(value) => {
                      setCustomAmount(value);
                      if (customError) setCustomError("");
                    }}
                    onCustomUnitChange={setCustomUnit}
                    onChoosePreset={(minutes) => {
                      setCustomError("");
                      choosePreset(minutes);
                    }}
                    onChooseIntervalPreset={chooseIntervalPreset}
                    onApplyCustom={applyCustom}
                  />
                </>
              ) : null}

              <GeminiApiKeySection />

              <div className="timer-settings-actions">
                <button
                  type="button"
                  className="timer-settings-cancel"
                  aria-label="Cancel timer settings"
                  onClick={handleClose}
                >
                  Anuluj
                </button>
                <button
                  type="button"
                  className="timer-settings-apply"
                  aria-label="Apply timer settings"
                  onClick={handleApply}
                >
                  Zastosuj
                </button>
              </div>
            </motion.div>
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}, (previous, next) => {
  if (previous.open !== next.open) return false;
  if (!previous.open) return true;
  if (previous.initialFocus !== next.initialFocus) return false;
  return (
    previous.settings === next.settings &&
    previous.compact === next.compact &&
    previous.onClose === next.onClose &&
    previous.onChange === next.onChange
  );
});
