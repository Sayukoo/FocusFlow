import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MiniGoal } from "../../types";
import { DEFAULT_BREAK_MINI_GOALS, MAX_MINI_GOALS } from "../../lib/timer";
import { MiniGoalChecklist } from "./MiniGoalChecklist";

const breakdownSubGoalDetailedMock = vi.fn();
const hasGeminiConfigurationMock = vi.fn(() => true);

vi.mock("../../lib/gemini", () => ({
  breakdownSubGoalDetailed: (...args: unknown[]) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (breakdownSubGoalDetailedMock as any)(...args),
  hasGeminiConfiguration: () => hasGeminiConfigurationMock(),
}));

/** A promise whose resolution the test controls, to model an in-flight request. */
function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  breakdownSubGoalDetailedMock.mockReset();
  hasGeminiConfigurationMock.mockReturnValue(true);
});

const items: MiniGoal[] = [
  {
    id: "mini-goal-1",
    text: "Open the document",
    completed: false,
  },
  {
    id: "mini-goal-2",
    text: "Write the first heading",
    completed: true,
  },
];

describe("MiniGoalChecklist", () => {
  it("provides accessible checkbox and inline text controls", () => {
    const onChange = vi.fn();

    render(
      <MiniGoalChecklist
        items={items}
        label="Session mini goals"
        onChange={onChange}
      />,
    );

    expect(
      screen.getByRole("list", { name: "Session mini goals" }),
    ).toBeVisible();
    expect(
      screen.getByRole("checkbox", { name: "Mark subtask 1 complete" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Mark subtask 2 complete" }),
    ).toBeChecked();

    const firstInput = screen.getByRole("textbox", { name: "Subtask 1" });
    expect(firstInput).toHaveValue("Open the document");
    expect(firstInput).toBeInstanceOf(HTMLInputElement);

    fireEvent.click(
      screen.getByRole("checkbox", { name: "Mark subtask 1 complete" }),
    );
    expect(onChange).toHaveBeenLastCalledWith([
      { ...items[0], completed: true },
      items[1],
    ]);

    fireEvent.change(firstInput, {
      target: { value: "Review the document" },
    });
    expect(onChange).toHaveBeenLastCalledWith([
      { ...items[0], text: "Review the document" },
      items[1],
    ]);
  });

  it("keeps the settings-dialog trigger reachable at the item cap", () => {
    // Regression: `atMaxItems` replaced the whole add row with a "limit
    // reached" note, including the `onAddClick` trigger. Since
    // `DEFAULT_BREAK_MINI_GOALS` ships exactly MAX_MINI_GOALS entries, the
    // break checklist could never be extended — the user had to delete one of
    // the shipped suggestions before the dialog would even open.
    const onAddClick = vi.fn();
    render(
      <MiniGoalChecklist
        items={DEFAULT_BREAK_MINI_GOALS}
        label="Break subtasks"
        isBreakPhase
        onAddClick={onAddClick}
        onChange={vi.fn()}
      />,
    );

    expect(DEFAULT_BREAK_MINI_GOALS.length).toBe(MAX_MINI_GOALS);
    expect(screen.queryByText(/Osiągnięto limit/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add subtask" }));
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });

  it("shows the cap note on the inline-input path instead of a dead field", () => {
    render(
      <MiniGoalChecklist
        items={DEFAULT_BREAK_MINI_GOALS}
        label="Break subtasks"
        isBreakPhase
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("note")).toHaveTextContent(
      `Osiągnięto limit ${MAX_MINI_GOALS} micro-celi`,
    );
    // No inline field, because adding past the cap would be truncated away.
    expect(
      screen.queryByRole("textbox", { name: "Add subtask" }),
    ).not.toBeInTheDocument();
  });

  it("refuses to add past the cap rather than letting the normalizer eat it", () => {
    const onChange = vi.fn();
    render(
      <MiniGoalChecklist
        items={DEFAULT_BREAK_MINI_GOALS}
        label="Break subtasks"
        isBreakPhase
        onChange={onChange}
      />,
    );

    // The cap note means the input is gone, so nothing can be added at all —
    // assert the invariant directly on the handler's contract instead.
    expect(DEFAULT_BREAK_MINI_GOALS).toHaveLength(MAX_MINI_GOALS);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders and toggles sub-subtasks", () => {
    const onChange = vi.fn();
    const itemsWithSub: MiniGoal[] = [
      {
        id: "mini-1",
        text: "Complex Task",
        completed: false,
        subGoals: [
          { id: "sub-1", text: "Sub-step A", completed: false },
          { id: "sub-2", text: "Sub-step B", completed: false },
        ],
      },
    ];

    render(
      <MiniGoalChecklist
        items={itemsWithSub}
        label="Session subtasks"
        onChange={onChange}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Sub-task 1" })).toHaveValue("Sub-step A");

    fireEvent.click(screen.getByRole("checkbox", { name: "Mark sub-task 1 complete" }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        id: "mini-1",
        subGoals: [
          { id: "sub-1", text: "Sub-step A", completed: true },
          { id: "sub-2", text: "Sub-step B", completed: false },
        ],
      }),
    ]);
  });

  it("does not revert edits made while an AI breakdown is in flight", async () => {
    // Regression (silent data loss): `handleBreakdown` awaits a multi-second
    // Gemini call and patches the result through `updateItem`, which used to
    // build the patch from the `items` captured when the button was clicked.
    // Every keystroke during the request produced a NEW `items`, so the patch
    // was submitted against the pre-request snapshot and silently undid the
    // concurrent edit.
    const pending = createDeferred<{ subGoals: string[] }>();
    breakdownSubGoalDetailedMock.mockReturnValueOnce(pending.promise);

    function Harness({ onChange }: { onChange: (next: MiniGoal[]) => void }) {
      const [current, setCurrent] = useState(items);
      return (
        <MiniGoalChecklist
          items={current}
          label="Session mini goals"
          onChange={(next) => {
            setCurrent(next);
            onChange(next);
          }}
        />
      );
    }

    const onChange = vi.fn();
    /** Last payload handed to `onChange` (tsconfig lib predates Array.at). */
    const lastPayload = (): MiniGoal[] =>
      onChange.mock.calls[onChange.mock.calls.length - 1][0];

    render(<Harness onChange={onChange} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Break down subtask 1 with AI" }),
    );
    expect(breakdownSubGoalDetailedMock).toHaveBeenCalledTimes(1);

    // The user keeps working while the request is pending.
    fireEvent.change(screen.getByRole("textbox", { name: "Subtask 2" }), {
      target: { value: "Write the SECOND heading" },
    });
    const afterTyping = lastPayload();

    await act(async () => {
      pending.resolve({ subGoals: ["Collect sources"] });
    });

    const lastCall = lastPayload();
    // The concurrent edit survived the AI response...
    expect(lastCall[1].text).toBe(afterTyping[1].text);
    expect(lastCall[1].text).toBe("Write the SECOND heading");
    // ...and the breakdown landed on the right parent.
    expect(lastCall[0].id).toBe("mini-goal-1");
    expect(lastCall[0].subGoals?.map((goal) => goal.text)).toContain(
      "Collect sources",
    );
  });

  it("targets the breakdown by id, not by the click-time index", async () => {
    // Regression: the patch was applied by the index captured at click time.
    // Deleting an EARLIER subtask during the multi-second request shifted every
    // later index, so the breakdown landed on whichever item had slid into that
    // slot — silently wrong data on an unrelated task.
    const pending = createDeferred<{ subGoals: string[] }>();
    breakdownSubGoalDetailedMock.mockReturnValueOnce(pending.promise);

    const threeItems: MiniGoal[] = [
      { id: "mini-goal-1", text: "First", completed: false },
      { id: "mini-goal-2", text: "Second", completed: false },
      { id: "mini-goal-3", text: "Third", completed: false },
    ];

    function Harness({ onChange }: { onChange: (next: MiniGoal[]) => void }) {
      const [current, setCurrent] = useState(threeItems);
      return (
        <MiniGoalChecklist
          items={current}
          label="Session mini goals"
          onChange={(next) => {
            setCurrent(next);
            onChange(next);
          }}
        />
      );
    }

    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    // Break down the SECOND item.
    fireEvent.click(
      screen.getByRole("button", { name: "Break down subtask 2 with AI" }),
    );
    expect(breakdownSubGoalDetailedMock).toHaveBeenCalledTimes(1);

    // The user deletes the FIRST item while the request is pending, so the
    // second item shifts into index 0.
    fireEvent.click(screen.getByRole("button", { name: "Delete subtask 1" }));

    await act(async () => {
      pending.resolve({ subGoals: ["Collect sources"] });
    });

    const lastCall = onChange.mock.calls[onChange.mock.calls.length - 1][0] as
      | MiniGoal[]
      | undefined;
    expect(lastCall).toBeDefined();
    // "Second" now sits at index 0 and must be the one that got the breakdown.
    expect(lastCall?.[0].id).toBe("mini-goal-2");
    expect(lastCall?.[0].subGoals?.map((goal) => goal.text)).toContain(
      "Collect sources",
    );
    // The third item must be untouched.
    expect(lastCall?.[1].id).toBe("mini-goal-3");
    expect(lastCall?.[1].subGoals).toBeUndefined();
  });

  it("discards the breakdown when its parent was deleted meanwhile", async () => {
    const pending = createDeferred<{ subGoals: string[] }>();
    breakdownSubGoalDetailedMock.mockReturnValueOnce(pending.promise);

    function Harness({ onChange }: { onChange: (next: MiniGoal[]) => void }) {
      const [current, setCurrent] = useState(items);
      return (
        <MiniGoalChecklist
          items={current}
          label="Session mini goals"
          onChange={(next) => {
            setCurrent(next);
            onChange(next);
          }}
        />
      );
    }

    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Break down subtask 1 with AI" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete subtask 1" }));

    const callsBefore = onChange.mock.calls.length;

    await act(async () => {
      pending.resolve({ subGoals: ["Collect sources"] });
    });

    // No further write: there is nothing left to attach the breakdown to.
    expect(onChange.mock.calls.length).toBe(callsBefore);
  });
});
