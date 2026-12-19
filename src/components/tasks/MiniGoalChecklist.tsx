import { memo, useEffect, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import {
  breakdownSubGoalDetailed,
  hasGeminiConfiguration,
} from "../../lib/gemini";
import { playMiniGoalCompletionChime } from "../../lib/phaseCues";
import {
  AI_SUBGOAL_ID_PREFIX,
  createMiniGoals,
  isAiSubGoalId,
  MAX_MINI_GOALS,
  MAX_MINI_GOAL_TEXT,
  normalizeMiniGoalText,
} from "../../lib/timer";
import type { MiniGoal } from "../../types";
import { Icon } from "../ui/Icon";
import { KaTeXTooltip } from "../ui/KaTeXTooltip";

interface MiniGoalChecklistProps {
  items: MiniGoal[];
  mainGoal?: string;
  userAboutMe?: string;
  workDurationMinutes?: number;
  /** Real timer shape, so Gemini is prompted with the actual session shape. */
  timerKind?: "timer" | "intervals";
  breakDurationMinutes?: number;
  label?: string;
  className?: string;
  isBreakPhase?: boolean;
  onAddClick?: () => void;
  onChange: (items: MiniGoal[]) => void;
}

// PERF: memo — the parent re-renders once per second (timer tick); the
// checklist only depends on its own items/callbacks, so skip the reconciliation.
export const MiniGoalChecklist = memo(function MiniGoalChecklist({
  items,
  mainGoal,
  userAboutMe,
  workDurationMinutes,
  timerKind,
  breakDurationMinutes,
  label = "Mini goals",
  className,
  isBreakPhase,
  onAddClick,
  onChange,
}: MiniGoalChecklistProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((item) => [item.id, item.text])),
  );
  const [subDrafts, setSubDrafts] = useState<Record<string, string>>({});
  const [decomposingId, setDecomposingId] = useState<string | null>(null);
  const [breakdownError, setBreakdownError] = useState("");
  const [newSubSubText, setNewSubSubText] = useState<Record<string, string>>({});
  const previousItemsRef = useRef(items);
  /**
   * Always-latest `items`, readable from async callbacks.
   *
   * `updateItem` used to build its patch from the `items` captured by the
   * enclosing render's closure. `handleBreakdown` awaits a multi-second Gemini
   * call and only disables the AI buttons meanwhile, so every keystroke and
   * checkbox in the meantime produced a NEW `items` — and when the response
   * landed, the patch was submitted against the pre-request snapshot, silently
   * reverting every concurrent edit.
   */
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function newGoalId(prefix: string): string {
    try {
      if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
        return `${prefix}-${crypto.randomUUID()}`;
      }
    } catch {
      // fall through to Math.random fallback
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  useEffect(() => {
    const previousItems = previousItemsRef.current;
    setDrafts((current) => {
      const next: Record<string, string> = {};
      for (const item of items) {
        const previous = previousItems.find(
          (previousItem) => previousItem.id === item.id,
        );
        const currentDraft = current[item.id];
        next[item.id] =
          currentDraft === undefined || currentDraft === previous?.text
            ? item.text
            : currentDraft;
      }
      return next;
    });

    setSubDrafts((current) => {
      const next: Record<string, string> = {};
      for (const item of items) {
        if (!item.subGoals) continue;
        const previousItem = previousItems.find((p) => p.id === item.id);
        for (const subItem of item.subGoals) {
          const previousSub = previousItem?.subGoals?.find(
            (ps) => ps.id === subItem.id,
          );
          const currentDraft = current[subItem.id];
          next[subItem.id] =
            currentDraft === undefined || currentDraft === previousSub?.text
              ? subItem.text
              : currentDraft;
        }
      }
      return next;
    });

    previousItemsRef.current = items;
  }, [items]);

  const updateItem = (index: number, patch: Partial<MiniGoal>) => {
    // Read the LIVE list, not the render-time closure (see `itemsRef`).
    onChange(
      itemsRef.current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleParentToggle = (index: number, completed: boolean) => {
    const item = items[index];
    if (!item) return;
    if (completed) {
      void playMiniGoalCompletionChime();
    }
    const updatedSubGoals = item.subGoals?.map((sg) => ({
      ...sg,
      completed,
    }));
    updateItem(index, {
      completed,
      ...(updatedSubGoals ? { subGoals: updatedSubGoals } : {}),
    });
  };

  const handleSubGoalToggle = (
    parentIndex: number,
    subIndex: number,
    completed: boolean,
  ) => {
    const parent = items[parentIndex];
    if (!parent || !parent.subGoals) return;

    if (completed) {
      void playMiniGoalCompletionChime();
    }

    const nextSubGoals = parent.subGoals.map((sg, i) =>
      i === subIndex ? { ...sg, completed } : sg,
    );

    const allCompleted =
      nextSubGoals.length > 0 && nextSubGoals.every((sg) => sg.completed);

    updateItem(parentIndex, {
      subGoals: nextSubGoals,
      completed: allCompleted ? true : completed ? parent.completed : false,
    });
  };

  const handleDeleteMiniGoal = (index: number) => {
    // Live list, same reason as `updateItem`.
    onChange(itemsRef.current.filter((_, itemIndex) => itemIndex !== index));
  };

  const commitText = (index: number, item: MiniGoal) => {
    const draft = drafts[item.id] ?? item.text;
    const text = normalizeMiniGoalText(draft);
    if (!text) {
      // A blank/whitespace-only field must NOT silently destroy the subtask
      // (e.g. select-all + accidental space + click away). Deleting is an
      // explicit action via the trash button; here we just restore the last
      // committed text.
      setDrafts((current) => ({ ...current, [item.id]: item.text }));
      return;
    }

    setDrafts((current) => ({ ...current, [item.id]: text }));
    if (text !== item.text) {
      updateItem(index, { text });
    }
  };

  const handleTextChange = (
    index: number,
    item: MiniGoal,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const text = event.target.value;
    setDrafts((current) => ({ ...current, [item.id]: text }));
    if (normalizeMiniGoalText(text)) {
      updateItem(index, { text });
    }
  };

  const handleTextKeyDown = (
    index: number,
    item: MiniGoal,
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitText(index, item);
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      // Cancel this field's edit only. Every keystroke is already pushed to
      // the parent, so reverting means writing the committed text back.
      // stopPropagation keeps the Escape from bubbling to the settings
      // dialog, which would close it and throw away every other change.
      event.preventDefault();
      event.stopPropagation();
      const committed = item.text;
      setDrafts((current) => ({ ...current, [item.id]: committed }));
      const normalized = normalizeMiniGoalText(committed);
      if (normalized && normalized !== committed) {
        updateItem(index, { text: normalized });
      }
      event.currentTarget.blur();
    }
  };

  const handleSubGoalTextChange = (
    parentIndex: number,
    subIndex: number,
    subItem: MiniGoal,
    text: string,
  ) => {
    setSubDrafts((current) => ({ ...current, [subItem.id]: text }));
    const parent = items[parentIndex];
    if (!parent || !parent.subGoals) return;

    if (normalizeMiniGoalText(text)) {
      const nextSubGoals = parent.subGoals.map((sg, i) =>
        i === subIndex ? { ...sg, text } : sg,
      );
      updateItem(parentIndex, { subGoals: nextSubGoals });
    }
  };

  const commitSubGoalText = (
    parentIndex: number,
    subIndex: number,
    subItem: MiniGoal,
  ) => {
    const draft = subDrafts[subItem.id] ?? subItem.text;
    const text = normalizeMiniGoalText(draft);
    const parent = items[parentIndex];
    if (!parent || !parent.subGoals) return;

    if (!text) {
      // Restore the last committed text instead of destroying the sub-goal;
      // removal is an explicit action via the trash button.
      setSubDrafts((current) => ({ ...current, [subItem.id]: subItem.text }));
      return;
    }

    setSubDrafts((current) => ({ ...current, [subItem.id]: text }));
    if (text !== subItem.text) {
      const nextSubGoals = parent.subGoals.map((sg, i) =>
        i === subIndex ? { ...sg, text } : sg,
      );
      updateItem(parentIndex, { subGoals: nextSubGoals });
    }
  };

  const handleDeleteSubGoal = (parentIndex: number, subIndex: number) => {
    const parent = items[parentIndex];
    if (!parent || !parent.subGoals) return;
    const nextSubGoals = parent.subGoals.filter((_, i) => i !== subIndex);
    updateItem(parentIndex, { subGoals: nextSubGoals });
  };

  const handleAddSubSubGoal = (parentIndex: number) => {
    const parent = items[parentIndex];
    if (!parent) return;
    const inputVal = newSubSubText[parent.id] ?? "";
    const text = normalizeMiniGoalText(inputVal);
    if (!text) {
      setNewSubSubText((current) => ({ ...current, [parent.id]: "" }));
      return;
    }

    const newSubItem: MiniGoal = {
      id: newGoalId("sub-goal"),
      text,
      completed: false,
    };

    const nextSubGoals = [...(parent.subGoals ?? []), newSubItem];
    updateItem(parentIndex, { subGoals: nextSubGoals });
    setNewSubSubText((current) => ({ ...current, [parent.id]: "" }));
  };

  const handleBreakdown = async (item: MiniGoal) => {
    if (decomposingId !== null) return;
    setDecomposingId(item.id);
    setBreakdownError("");

    // Identify the target by ID, not by the click-time index. The request takes
    // seconds, and the user can DELETE an earlier subtask meanwhile — which
    // shifts every later index, so patching by `parentIndex` wrote the
    // breakdown onto whatever item had slid into that slot.
    const parentId = item.id;
    const snapshot = itemsRef.current;

    try {
      const result = await breakdownSubGoalDetailed(
        item,
        mainGoal ?? "",
        snapshot,
        {
          kind: timerKind ?? "timer",
          workDurationMinutes: workDurationMinutes ?? 25,
          breakDurationMinutes: breakDurationMinutes ?? null,
          userAboutMe,
        },
      );
      if (!mountedRef.current) return;

      if (result.subGoals.length > 0) {
        const generated = createMiniGoals(result.subGoals);
        // Re-resolve against the CURRENT list.
        const liveIndex = itemsRef.current.findIndex(
          (entry) => entry.id === parentId,
        );
        // The parent was deleted while the request was in flight: there is
        // nothing left to attach the breakdown to.
        if (liveIndex < 0) return;

        const existing = itemsRef.current[liveIndex]?.subGoals ?? [];
        if (existing.length > 0) {
          // Never silently destroy sub-goals the user wrote by hand: replace
          // only the AI-produced tail and keep what is already there.
          const generatedTexts = new Set(generated.map((goal) => goal.text));
          const kept = existing.filter(
            (goal) => !generatedTexts.has(goal.text) && !isAiSubGoalId(goal.id),
          );
          updateItem(liveIndex, {
            subGoals: [
              ...kept,
              ...generated.map((goal) => ({
                ...goal,
                id: `${AI_SUBGOAL_ID_PREFIX}${goal.id}`,
              })),
            ],
          });
        } else {
          updateItem(liveIndex, { subGoals: generated });
        }
      } else {
        setBreakdownError("AI nie zwrócił żadnego podzadania.");
      }
    } catch (error) {
      // Surface the failure instead of silently doing nothing.
      setBreakdownError(
        error instanceof Error
          ? error.message
          : "Nie udało się rozłożyć zadania na podzadania.",
      );
    } finally {
      if (mountedRef.current) setDecomposingId(null);
    }
  };

  const [newSubtaskText, setNewSubtaskText] = useState("");
  // The normalizer truncates beyond the cap, so adding past it through the
  // inline field would look like a dead button. Disable it explicitly instead.
  //
  // Only the INLINE field is gated. `onAddClick` opens the Timer Settings
  // dialog, which is the only place the cap is actually enforced, so hiding
  // that trigger at the cap made the list a dead end: with the shipped
  // `DEFAULT_BREAK_MINI_GOALS` (exactly MAX_MINI_GOALS entries) a user had to
  // delete a default break suggestion before they could open the dialog and
  // add their own.
  const atMaxItems = !onAddClick && items.length >= MAX_MINI_GOALS;

  const handleAddSubtask = () => {
    const text = normalizeMiniGoalText(newSubtaskText);
    if (!text) {
      setNewSubtaskText("");
      return;
    }
    if (items.length >= MAX_MINI_GOALS) {
      setNewSubtaskText("");
      return;
    }
    const newGoal: MiniGoal = {
      id: newGoalId("mini-goal"),
      text,
      completed: false,
    };
    onChange([...items, newGoal]);
    setNewSubtaskText("");
  };

  const handleNewSubtaskKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleAddSubtask();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setNewSubtaskText("");
      event.currentTarget.blur();
    }
  };

  const canUseAiBreakdown = hasGeminiConfiguration();

  return (
    <div
      className={[
        "mini-goals-wrapper",
        isBreakPhase ? "is-break-phase" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {breakdownError ? (
        <p className="mini-goals-breakdown-error" role="alert">
          {breakdownError}
        </p>
      ) : null}
      <ul
        className={["mini-goals-list", className].filter(Boolean).join(" ")}
        aria-label={label}
      >
        {items.map((item, index) => (
          <li
            key={item.id}
            className={[
              item.completed ? "is-complete" : "",
              item.subGoals && item.subGoals.length > 0 ? "has-subgoals-wrap" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div className="mini-goal-main-row">
              <input
                className="mini-goal-check"
                type="checkbox"
                checked={item.completed}
                aria-label={`Mark subtask ${index + 1} complete`}
                onChange={(event) =>
                  handleParentToggle(index, event.target.checked)
                }
              />
              <input
                className="mini-goal-input"
                type="text"
                value={drafts[item.id] ?? item.text}
                aria-label={`Subtask ${index + 1}`}
                maxLength={MAX_MINI_GOAL_TEXT}
                onChange={(event) => handleTextChange(index, item, event)}
                onBlur={() => commitText(index, item)}
                onKeyDown={(event) => handleTextKeyDown(index, item, event)}
              />
              <button
                type="button"
                className="mini-subgoal-delete-btn"
                aria-label={`Delete subtask ${index + 1}`}
                title="Usuń micro-cel"
                onClick={() => handleDeleteMiniGoal(index)}
              >
                <Icon name="close" size={11} />
              </button>
              {canUseAiBreakdown ? (
                <KaTeXTooltip formula="\text{Break down subtask with Gemini AI}">
                  <button
                    type="button"
                    className={[
                      "mini-goal-ai-btn",
                      decomposingId === item.id ? "is-loading" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-label={`Break down subtask ${index + 1} with AI`}
                    disabled={decomposingId !== null}
                    onClick={() => void handleBreakdown(item)}
                  >
                    <Icon name="sparkles" size={13} />
                  </button>
                </KaTeXTooltip>
              ) : null}
            </div>

            {item.subGoals && item.subGoals.length > 0 ? (
              <ul className="mini-subgoals-list">
                {item.subGoals.map((subItem, subIndex) => (
                  <li
                    key={subItem.id}
                    className={subItem.completed ? "is-complete" : undefined}
                  >
                    <input
                      className="mini-goal-check mini-subgoal-check"
                      type="checkbox"
                      checked={subItem.completed}
                      aria-label={`Mark sub-task ${subIndex + 1} complete`}
                      onChange={(e) =>
                        handleSubGoalToggle(index, subIndex, e.target.checked)
                      }
                    />
                    <input
                      className="mini-goal-input mini-subgoal-input"
                      type="text"
                      value={subDrafts[subItem.id] ?? subItem.text}
                      aria-label={`Sub-task ${subIndex + 1}`}
                      maxLength={MAX_MINI_GOAL_TEXT}
                      onChange={(e) =>
                        handleSubGoalTextChange(
                          index,
                          subIndex,
                          subItem,
                          e.target.value,
                        )
                      }
                      onBlur={() => commitSubGoalText(index, subIndex, subItem)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitSubGoalText(index, subIndex, subItem);
                          e.currentTarget.blur();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          const committed = subItem.text;
                          setSubDrafts((curr) => ({
                            ...curr,
                            [subItem.id]: committed,
                          }));
                          const parent0 = items[index];
                          if (parent0?.subGoals) {
                            const normalized = normalizeMiniGoalText(committed);
                            if (normalized && normalized !== committed) {
                              updateItem(index, {
                                subGoals: parent0.subGoals.map((sg, i) =>
                                  i === subIndex
                                    ? { ...sg, text: normalized }
                                    : sg,
                                ),
                              });
                            }
                          }
                          e.currentTarget.blur();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="mini-subgoal-delete-btn"
                      aria-label="Delete sub-task"
                      onClick={() => handleDeleteSubGoal(index, subIndex)}
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </li>
                ))}
                <li className="mini-subgoal-add-item">
                  <span className="mini-subgoal-add-plus" aria-hidden="true">+</span>
                  <input
                    className="mini-goal-input mini-subgoal-input mini-subgoal-add-input"
                    type="text"
                    value={newSubSubText[item.id] ?? ""}
                    placeholder="Add sub-subtask…"
                    aria-label={`Add sub-subtask under subtask ${index + 1}`}
                    onChange={(e) =>
                      setNewSubSubText((curr) => ({
                        ...curr,
                        [item.id]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddSubSubGoal(index);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setNewSubSubText((curr) => ({
                          ...curr,
                          [item.id]: "",
                        }));
                        e.currentTarget.blur();
                      }
                    }}
                  />
                </li>
              </ul>
            ) : null}
          </li>
        ))}
        <li className="mini-goal-add-item">
          {atMaxItems ? (
            <span className="mini-goal-add-limit" role="note">
              Osiągnięto limit {MAX_MINI_GOALS} micro-celi
            </span>
          ) : onAddClick ? (
            <button
              type="button"
              className="mini-goal-add-trigger-btn"
              onClick={onAddClick}
              aria-label="Add subtask"
            >
              <span className="mini-goal-add-plus" aria-hidden="true">+</span>
              <span className="mini-goal-add-placeholder">Add subtask…</span>
            </button>
          ) : (
            <>
              <span className="mini-goal-add-plus" aria-hidden="true">+</span>
              <input
                className="mini-goal-input mini-goal-add-input"
                type="text"
                value={newSubtaskText}
                placeholder="Add subtask…"
                aria-label="Add new subtask"
                maxLength={MAX_MINI_GOAL_TEXT}
                onChange={(e) => setNewSubtaskText(e.target.value)}
                onBlur={handleAddSubtask}
                onKeyDown={handleNewSubtaskKeyDown}
              />
            </>
          )}
        </li>
      </ul>
    </div>
  );
});

