import { useState, type FormEvent } from "react";
import { MAX_THOUGHT_LENGTH } from "../../lib/thoughts";
import type { ParkedThought } from "../../types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";

interface ThoughtsPanelProps {
  open: boolean;
  thoughts: ParkedThought[];
  onPark: (text: string) => void;
  onRemove: (id: string) => void;
  /** Turns a parked thought into a subtask of the current session. */
  onPromote: (thought: ParkedThought) => void;
  onClose: () => void;
}

export default function ThoughtsPanel({
  open,
  thoughts,
  onPark,
  onRemove,
  onPromote,
  onClose,
}: ThoughtsPanelProps) {
  const [draft, setDraft] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onPark(draft);
    setDraft("");
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="popover"
      className="thoughts-panel"
      label="Zaparkowane myśli"
      title="Zaparkowane myśli"
      closeLabel="Zamknij zaparkowane myśli"
    >
      <form className="field-row" onSubmit={handleSubmit}>
        <input
          type="text"
          className="field"
          value={draft}
          maxLength={MAX_THOUGHT_LENGTH}
          placeholder="Co chodzi Ci po głowie?"
          aria-label="Nowa myśl"
          data-autofocus
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="icon-btn"
          aria-label="Zaparkuj myśl"
          disabled={!draft.trim()}
        >
          <Icon name="plus" size={16} />
        </button>
      </form>
      {thoughts.length === 0 ? (
        <p className="empty-note">
          Zapisz to, co Cię rozprasza, i wróć do zadania. Tu poczeka.
        </p>
      ) : (
        <ul className="thoughts-list">
          {thoughts.map((thought) => (
            <li key={thought.id}>
              <span>{thought.text}</span>
              <button
                type="button"
                className="icon-btn icon-btn--small"
                aria-label={`Dodaj do podzadań: ${thought.text}`}
                data-tip="Dodaj do podzadań"
                onClick={() => onPromote(thought)}
              >
                <Icon name="plus" size={15} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--small"
                aria-label={`Załatwione: ${thought.text}`}
                data-tip="Załatwione"
                onClick={() => onRemove(thought.id)}
              >
                <Icon name="check" size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
