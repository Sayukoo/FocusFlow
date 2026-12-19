import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { generateMiniGoalsDetailed, hasGeminiConfiguration } from "../../lib/gemini";
import { createMiniGoals, MAX_GOAL_LENGTH, MAX_MINI_GOALS, MIN_GOAL_LENGTH, normalizeGoal } from "../../lib/timer";
import type { InlineGoalEditorProps } from "../../types";
import { GeminiApiKeySection } from "../settings/GeminiApiKeySection";
import { Icon } from "../ui/Icon";
import { KaTeXTooltip } from "../ui/KaTeXTooltip";

export function InlineGoalEditor({
  settings, value, placeholder, invalid, inputRef,
  onValueChange, onCommit, onSubmit, onSettingsChange,
}: InlineGoalEditorProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  const requestRef = useRef<AbortController | null>(null);
  const latestRef = useRef({ settings, value });
  latestRef.current = { settings, value };
  const goalLength = normalizeGoal(value).length;
  const canImprove = goalLength >= MIN_GOAL_LENGTH;

  useEffect(() => () => requestRef.current?.abort(), []);

  useEffect(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    setLoading(false);
    setQuestion("");
    setAnswer("");
    setError("");
  }, [value]);

  useLayoutEffect(() => {
    const resize = () => {
      const input = inputRef.current;
      if (!input) return;
      input.style.height = "0px";
      input.style.height = `${input.scrollHeight}px`;
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [value, placeholder, inputRef]);

  const improveGoal = async (clarification = "") => {
    if (!canImprove || requestRef.current) return;
    if (!hasGeminiConfiguration()) {
      setShowSetup((current) => !current);
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    const goal = normalizeGoal(value);
    setLoading(true);
    setError("");
    try {
      const generated = await generateMiniGoalsDetailed(goal, {
        kind: settings.kind === "intervals" ? "intervals" : "timer",
        workDurationMinutes: settings.kind === "timer"
          ? settings.durationMinutes ?? 25 : settings.workDurationMinutes,
        breakDurationMinutes: settings.kind === "intervals" ? settings.breakDurationMinutes : null,
        userAboutMe: settings.userAboutMe,
      }, controller.signal, clarification);
      if (controller.signal.aborted || normalizeGoal(latestRef.current.value) !== goal) return;
      if (generated.clarifyingQuestion && !generated.miniGoals.length) {
        setQuestion(generated.clarifyingQuestion);
        return;
      }
      if (!generated.miniGoals.length && !generated.improvedGoal) {
        setError("AI nie zwróciło propozycji. Spróbuj ponownie.");
        return;
      }
      const current = latestRef.current.settings;
      const improved = normalizeGoal(generated.improvedGoal);
      // Keep the goal valid and preserve every manually entered/completed subtask,
      // including edits made while Gemini was answering.
      const finalGoal = improved.length >= MIN_GOAL_LENGTH ? improved : goal;
      const seen = new Set(current.miniGoals.map((item) => item.text.toLocaleLowerCase()));
      const additions = createMiniGoals(generated.miniGoals).filter((item) => {
        const key = item.text.toLocaleLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, Math.max(0, MAX_MINI_GOALS - current.miniGoals.length));
      onValueChange(finalGoal);
      onSettingsChange({
        ...current, goal: finalGoal,
        miniGoals: [...current.miniGoals, ...additions.map((item) => ({
          ...item, id: `mini-goal-${crypto.randomUUID()}`,
        }))],
      });
      setQuestion("");
      setAnswer("");
    } catch {
      if (!controller.signal.aborted) setError("Nie udało się połączyć z AI. Spróbuj ponownie.");
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  };

  return (
    <div className="timer-goal-inline-wrap">
      <form className="timer-goal-inline-form" onSubmit={onSubmit} noValidate>
        <textarea
          ref={inputRef}
          rows={1}
          className={`timer-goal-input${invalid ? " is-required-error" : ""}`}
          value={value}
          placeholder={placeholder}
          aria-label="Stwórz główne zadanie"
          aria-invalid={invalid}
          aria-describedby={invalid || !canImprove ? "inline-goal-hint" : undefined}
          maxLength={MAX_GOAL_LENGTH}
          onChange={(event) => onValueChange(event.target.value)}
          onBlur={onCommit}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.blur();
            }
          }}
        />
        <KaTeXTooltip formula={canImprove
          ? "\\text{Ulepsz cel i dodaj podzadania z AI}"
          : `\\text{Wpisz co najmniej ${MIN_GOAL_LENGTH} znaków, aby użyć AI}`}
          wrapperClassName="inline-goal-ai-tip"
        >
          <button
            type="button"
            className={`inline-goal-ai-btn${loading ? " is-loading" : ""}`}
            aria-label="Ulepsz cel z AI"
            aria-disabled={!canImprove || loading}
            aria-busy={loading}
            onClick={() => void improveGoal()}
          >
            <Icon name="sparkles" size={17} />
          </button>
        </KaTeXTooltip>
      </form>
      <span id="inline-goal-hint" className={`inline-goal-hint${invalid ? " is-error" : ""}`}
        role={invalid ? "alert" : undefined}>
        {invalid ? `Wpisz cel — minimum ${MIN_GOAL_LENGTH} znaków.`
          : !canImprove ? `${goalLength}/${MIN_GOAL_LENGTH}` : ""}
      </span>
      {loading ? <span className="inline-goal-status" role="status">AI ulepsza cel…</span> : null}
      {error ? <span className="inline-goal-status is-error" role="alert">{error}</span> : null}
      {question ? (
        <form className="inline-goal-clarification" onSubmit={(event) => {
          event.preventDefault();
          if (answer.trim()) void improveGoal(answer);
        }}>
          <label htmlFor="inline-goal-answer">{question}</label>
          <div>
            <input id="inline-goal-answer" value={answer} maxLength={240}
              placeholder="Doprecyzuj cel…" onChange={(event) => setAnswer(event.target.value)} />
            <KaTeXTooltip formula="\\text{Użyj odpowiedzi}">
              <button type="submit" className="inline-goal-ai-btn" aria-label="Użyj odpowiedzi"
                disabled={loading || !answer.trim()}><Icon name="check" size={16} /></button>
            </KaTeXTooltip>
          </div>
        </form>
      ) : null}
      {showSetup ? <GeminiApiKeySection compact onKeyChange={() => {
        if (hasGeminiConfiguration()) setShowSetup(false);
      }} /> : null}
    </div>
  );
}
