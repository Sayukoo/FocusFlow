import { memo, useEffect, useRef, useState } from "react";
import { pluralPl } from "../../lib/format";
import type { TimerSettings } from "../../types";

interface GoalLineProps {
  settings: TimerSettings;
  /** Changes whenever the field should grab focus, e.g. "timer needs a goal". */
  focusRequest: number;
  hint?: string;
  onCommit: (goal: string) => void;
  onOpenDetails: () => void;
}

function placeholderFor(settings: TimerSettings): string {
  if (settings.kind === "infinite") return "Co chcesz teraz zrobić?";
  const minutes =
    settings.kind === "timer"
      ? (settings.durationMinutes ?? 25)
      : settings.workDurationMinutes;
  return `Co zrobisz przez ${minutes} ${pluralPl(minutes, "minutę", "minuty", "minut")}?`;
}

export const GoalLine = memo(function GoalLine({
  settings,
  focusRequest,
  hint,
  onCommit,
  onOpenDetails,
}: GoalLineProps) {
  const { goal } = settings;
  const [draft, setDraft] = useState(goal);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => setDraft(goal), [goal]);
  useEffect(() => {
    if (focusRequest > 0) inputRef.current?.focus();
  }, [focusRequest]);

  if (goal) {
    return (
      <button
        type="button"
        className="goal-text"
        aria-label={`Główne zadanie: ${goal}. Kliknij, aby edytować`}
        onClick={onOpenDetails}
      >
        {goal}
      </button>
    );
  }

  const commit = () => {
    const trimmed = cancelledRef.current ? "" : draft.trim();
    cancelledRef.current = false;
    if (trimmed) onCommit(trimmed);
    else setDraft("");
  };

  return (
    <form
      className="goal-form"
      onSubmit={(event) => {
        event.preventDefault();
        // Blurring commits, and hands the keyboard back to the shortcuts.
        inputRef.current?.blur();
      }}
    >
      <input
        ref={inputRef}
        type="text"
        className="goal-input"
        value={draft}
        placeholder={placeholderFor(settings)}
        aria-label="Stwórz główne zadanie"
        aria-describedby={hint ? "goal-hint" : undefined}
        maxLength={300}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          cancelledRef.current = true;
          event.currentTarget.blur();
        }}
      />
      {hint ? (
        <p id="goal-hint" className="goal-hint" role="status">
          {hint}
        </p>
      ) : null}
    </form>
  );
});
