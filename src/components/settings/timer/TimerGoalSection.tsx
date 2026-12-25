import type { RefObject } from "react";
import type { MiniGoal, TimerSettings } from "../../../types";
import { Icon } from "../../ui/Icon";
import { MiniGoalChecklist } from "../../tasks/MiniGoalChecklist";
import { GeminiApiKeySection } from "../GeminiApiKeySection";

interface TimerGoalSectionProps {
  settings: TimerSettings;
  goalDraft: string;
  goalError: string;
  miniGoals: MiniGoal[];
  miniGoalsLoading: boolean;
  miniGoalsError: string;
  /** The user asked for AI subtasks, but there is no Gemini key yet. */
  needsKey: boolean;
  clarificationQuestion: string;
  clarificationAnswer: string;
  goalInputRef: RefObject<HTMLTextAreaElement | null>;
  onGoalChange: (nextGoal: string) => void;
  onGoalCommit: () => void;
  onRequestMiniGoals: (answer?: string) => void;
  onClarificationAnswerChange: (answer: string) => void;
  onMiniGoalsChange: (next: MiniGoal[]) => void;
  onKeySaved: () => void;
}

export function TimerGoalSection({
  settings,
  goalDraft,
  goalError,
  miniGoals,
  miniGoalsLoading,
  miniGoalsError,
  needsKey,
  clarificationQuestion,
  clarificationAnswer,
  goalInputRef,
  onGoalChange,
  onGoalCommit,
  onRequestMiniGoals,
  onClarificationAnswerChange,
  onMiniGoalsChange,
  onKeySaved,
}: TimerGoalSectionProps) {
  return (
    <div className="goal-section">
      <div className="goal-section-label">
        <label htmlFor="timer-work-goal">Główne zadanie</label>
        {settings.kind !== "infinite" ? (
          <button
            type="button"
            className={
              miniGoalsLoading
                ? "text-btn mini-goals-icon-button is-loading"
                : "text-btn mini-goals-icon-button"
            }
            aria-label={
              miniGoalsLoading ? "Generating mini goals" : "Generate mini goals"
            }
            aria-busy={miniGoalsLoading}
            data-tip="AI rozbije cel na 3–5 małych kroków"
            disabled={miniGoalsLoading}
            onClick={() => void onRequestMiniGoals()}
          >
            <Icon name="sparkles" size={15} />
            {miniGoalsLoading ? "Rozbijam…" : "Rozbij na kroki"}
          </button>
        ) : null}
      </div>

      <textarea
        ref={goalInputRef}
        id="timer-work-goal"
        className="field"
        rows={2}
        maxLength={300}
        placeholder="Co chcesz skończyć w tej sesji?"
        value={goalDraft}
        aria-label={settings.kind === "infinite" ? "Finite goal" : "Work goal"}
        aria-invalid={Boolean(goalError)}
        aria-describedby={goalError ? "timer-goal-error" : undefined}
        required={settings.kind !== "infinite"}
        onChange={(event) => onGoalChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onGoalCommit();
          }
        }}
      />

      {goalError ? (
        <p id="timer-goal-error" className="form-error" role="alert">
          {goalError}
        </p>
      ) : null}
      {miniGoalsError ? (
        <p className="form-error" role="alert">
          {miniGoalsError}
        </p>
      ) : null}
      {needsKey ? (
        <div role="status">
          <p className="panel-note">
            Do rozbijania celu potrzebny jest bezpłatny klucz Gemini.
          </p>
          <GeminiApiKeySection onKeyChange={(key) => key && onKeySaved()} />
        </div>
      ) : null}
      {clarificationQuestion ? (
        <div className="clarification" role="group" aria-label="Pytanie od AI">
          <p>{clarificationQuestion}</p>
          <div className="field-row">
            <input
              type="text"
              className="field"
              value={clarificationAnswer}
              maxLength={240}
              aria-label="Clarification answer"
              placeholder="Twoja odpowiedź"
              onChange={(event) =>
                onClarificationAnswerChange(event.target.value)
              }
            />
            <button
              type="button"
              className="icon-btn"
              aria-label="Generate mini goals from clarification"
              data-tip="Wyślij odpowiedź"
              disabled={miniGoalsLoading || !clarificationAnswer.trim()}
              onClick={() => void onRequestMiniGoals(clarificationAnswer)}
            >
              <Icon name="check" size={18} />
            </button>
          </div>
        </div>
      ) : null}
      {settings.kind !== "infinite" ? (
        <MiniGoalChecklist
          items={miniGoals}
          mainGoal={goalDraft}
          userAboutMe={settings.userAboutMe}
          workDurationMinutes={settings.workDurationMinutes}
          label="Mini goals"
          onChange={onMiniGoalsChange}
        />
      ) : null}
    </div>
  );
}
