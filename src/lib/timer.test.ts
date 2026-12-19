import { describe, expect, it } from "vitest";
import type { MiniGoal, TimerSettings } from "../types";
import {
  AI_SUBGOAL_ID_PREFIX,
  createMiniGoals,
  createTimerClock,
  DEFAULT_BREAK_MINI_GOALS,
  elapsedSecondsFromMs,
  getIntervalPhase,
  intervalDurationsMs,
  isAiSubGoalId,
  isFocusAnalyticsEligible,
  MAX_MINI_GOAL_TEXT,
  normalizeMiniGoalText,
  normalizeTimerSettings,
  normalizeUserAboutMe,
  pauseTimerClock,
  readTimerElapsedMs,
  resetMiniGoalProgress,
  startTimerClock,
  timerLimitMs,
} from "./timer";

describe("timer clock", () => {
  it("uses wall-clock deltas instead of interval tick counts", () => {
    const clock = createTimerClock();

    startTimerClock(clock, 10_000);
    expect(readTimerElapsedMs(clock, 12_750)).toBe(2_750);
    expect(elapsedSecondsFromMs(readTimerElapsedMs(clock, 12_750))).toBe(2);

    pauseTimerClock(clock, 13_400);
    expect(clock).toEqual({ elapsedMs: 3_400, startedAtMs: null });

    startTimerClock(clock, 20_000);
    expect(readTimerElapsedMs(clock, 21_250)).toBe(4_650);
  });

  it("does not restart an already running clock", () => {
    const clock = createTimerClock();

    startTimerClock(clock, 1_000);
    startTimerClock(clock, 4_000);

    expect(readTimerElapsedMs(clock, 5_000)).toBe(4_000);
  });

  it("calculates finite timer limits", () => {
    const timer: TimerSettings = {
      kind: "timer",
      durationMinutes: 25,
      pauseWhenMusicPaused: true,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      goal: "",
      miniGoals: [],
      phaseSoundEnabled: true,
      phaseVoiceEnabled: false,
      voicePack: "system",
      discordRpcEnabled: true,
      appLockEnabled: false,
      allowedApps: [],
    };
    const infinite: TimerSettings = {
      kind: "infinite",
      durationMinutes: null,
      pauseWhenMusicPaused: true,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      goal: "",
      miniGoals: [],
      phaseSoundEnabled: true,
      phaseVoiceEnabled: false,
      voicePack: "system",
      discordRpcEnabled: true,
      appLockEnabled: false,
      allowedApps: [],
    };

    expect(timerLimitMs(timer)).toBe(1_500_000);
    expect(timerLimitMs(infinite)).toBeNull();
  });

  it("normalizes legacy settings and safe work goals", () => {
    const normalized = normalizeTimerSettings({
      kind: "intervals",
      durationMinutes: 30,
      pauseWhenMusicPaused: false,
      goal: "  Draft   the outline\nfor tomorrow  ",
    });

    expect(normalized).toEqual({
      kind: "intervals",
      durationMinutes: 30,
      pauseWhenMusicPaused: false,
      workDurationMinutes: 30,
      breakDurationMinutes: 5,
      goal: "Draft the outline for tomorrow",
      userAboutMe: "",
      miniGoals: [],
      breakMiniGoals: [],
      phaseSoundEnabled: true,
      phaseVoiceEnabled: true,
      voicePack: "calm-female",
      discordRpcEnabled: true,
      appLockEnabled: false,
      allowedApps: [],
    });
  });

  it("normalizes and retains userAboutMe context", () => {
    const normalized = normalizeTimerSettings({
      kind: "intervals",
      durationMinutes: 25,
      userAboutMe: "  Senior   Developer. React & Node.js  ",
    });

    expect(normalized.userAboutMe).toBe("Senior Developer. React & Node.js");
  });

  it("preserves long mini-goal text without truncation", () => {
    const longText =
      "Wybierz jeden temat, który autentycznie Cię ciekawi (nie musi być idealnie naukowy, wystarczy, że jest dla Ciebie fascynujący i zachęca do dalszego researchu).";

    expect(normalizeMiniGoalText(longText)).toBe(longText);
    expect(createMiniGoals([longText])[0]?.text).toBe(longText);
  });

  it("falls back to goal-free infinite mode for invalid finite storage", () => {
    expect(
      normalizeTimerSettings({
        kind: "timer",
        durationMinutes: 60,
        pauseWhenMusicPaused: true,
        goal: "   ",
      }),
    ).toMatchObject({
      kind: "infinite",
      durationMinutes: null,
      goal: "",
    });
  });

  it("never destroys the goal or subtasks when switching to infinite mode", () => {
    // Regression: switching the timer mode used to wipe the work goal and every
    // mini-goal, so returning to a finite mode lost the whole session.
    const result = normalizeTimerSettings({
      kind: "infinite",
      durationMinutes: null,
      pauseWhenMusicPaused: true,
      goal: "Napisz raport",
      miniGoals: [
        { id: "a", text: "Zbierz dane", completed: false },
        { id: "b", text: "Napisz wstęp", completed: true },
      ],
    });

    expect(result.kind).toBe("infinite");
    expect(result.goal).toBe("Napisz raport");
    expect(result.miniGoals.map((goal) => goal.text)).toEqual([
      "Zbierz dane",
      "Napisz wstęp",
    ]);
    expect(result.miniGoals[1]?.completed).toBe(true);
  });

  it("keeps every shipped break mini-goal (no silent 5-item truncation)", () => {
    // DEFAULT_BREAK_MINI_GOALS ships 6 items; a lower normalizer cap made the
    // last one vanish the first time the user ticked any break task.
    const result = normalizeTimerSettings({
      kind: "intervals",
      durationMinutes: 25,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      pauseWhenMusicPaused: true,
      goal: "Praca",
      breakMiniGoals: DEFAULT_BREAK_MINI_GOALS,
    });

    expect(result.breakMiniGoals).toHaveLength(DEFAULT_BREAK_MINI_GOALS.length);
  });

  it("caps mini-goal text length instead of storing unbounded text", () => {
    const long = "x".repeat(500);
    expect(normalizeMiniGoalText(long)).toHaveLength(MAX_MINI_GOAL_TEXT);
  });

  it("preserves paragraph breaks in the multi-line about-me field", () => {
    // Regression: normalizeUserAboutMe collapsed newlines to spaces, which
    // reformatted the user's text under the cursor on every save.
    expect(normalizeUserAboutMe("  Jestem   psychologiem. \n\n\n Mam  lęk.  ")).toBe(
      "Jestem psychologiem.\n\nMam lęk.",
    );
  });

  it("migrates generated text and preserves mini-goal progress safely", () => {
    const generated = createMiniGoals([
      "  Open   the document ",
      "Write the first heading",
    ]);
    const restored = normalizeTimerSettings({
      kind: "timer",
      durationMinutes: 25,
      goal: "Finish the outline",
      miniGoals: [
        { ...generated[0], completed: true },
        generated[1],
      ],
    });

    expect(restored.miniGoals).toEqual([
      { id: "mini-goal-1", text: "Open the document", completed: true },
      { id: "mini-goal-2", text: "Write the first heading", completed: false },
    ]);
    expect(resetMiniGoalProgress(restored.miniGoals)).toEqual([
      { id: "mini-goal-1", text: "Open the document", completed: false },
      { id: "mini-goal-2", text: "Write the first heading", completed: false },
    ]);
  });

  describe("resetMiniGoalProgress", () => {
    it("drops AI-generated sub-goals so a new session does not inherit the last breakdown", () => {
      // Regression: the reset preserved `subGoals` verbatim, so after a
      // session reset the user was still looking at the previous session's
      // Gemini breakdown as if it were this session's plan.
      const withAi: MiniGoal[] = [
        {
          id: "mini-goal-1",
          text: "Write the report",
          completed: true,
          subGoals: [
            { id: `${AI_SUBGOAL_ID_PREFIX}mini-goal-1`, text: "Collect data", completed: false },
            { id: `${AI_SUBGOAL_ID_PREFIX}mini-goal-2`, text: "Draft outline", completed: false },
          ],
        },
      ];
      const reset = resetMiniGoalProgress(withAi);
      expect(reset[0].completed).toBe(false);
      expect(reset[0].subGoals ?? []).toEqual([]);
    });

    it("keeps hand-written sub-goals and clears their completion", () => {
      const mixed: MiniGoal[] = [
        {
          id: "mini-goal-1",
          text: "Write the report",
          completed: true,
          subGoals: [
            { id: "hand-written", text: "Ask Dana for the numbers", completed: true },
            { id: `${AI_SUBGOAL_ID_PREFIX}mini-goal-9`, text: "Stale AI step", completed: false },
          ],
        },
      ];
      const reset = resetMiniGoalProgress(mixed);
      expect(reset[0].subGoals).toEqual([
        { id: "hand-written", text: "Ask Dana for the numbers", completed: false },
      ]);
    });

    it("leaves goals without sub-goals untouched", () => {
      const plain: MiniGoal[] = [
        { id: "mini-goal-1", text: "Write the report", completed: true },
      ];
      expect(resetMiniGoalProgress(plain)).toEqual([
        { id: "mini-goal-1", text: "Write the report", completed: false },
      ]);
    });

    it("does not mutate the input", () => {
      const withAi: MiniGoal[] = [
        {
          id: "mini-goal-1",
          text: "Write the report",
          completed: true,
          subGoals: [
            { id: `${AI_SUBGOAL_ID_PREFIX}x`, text: "AI step", completed: false },
          ],
        },
      ];
      resetMiniGoalProgress(withAi);
      expect(withAi[0].completed).toBe(true);
      expect(withAi[0].subGoals).toHaveLength(1);
    });
  });

  describe("isAiSubGoalId", () => {
    it("recognises the AI prefix", () => {
      expect(isAiSubGoalId(`${AI_SUBGOAL_ID_PREFIX}mini-goal-1`)).toBe(true);
      expect(isAiSubGoalId("mini-goal-1")).toBe(false);
      expect(isAiSubGoalId("hand-written")).toBe(false);
    });
  });

  it("derives deterministic work and break phases from wall-clock elapsed time", () => {
    const settings: TimerSettings = {
      kind: "intervals",
      durationMinutes: 25,
      pauseWhenMusicPaused: true,
      workDurationMinutes: 25,
      breakDurationMinutes: 5,
      goal: "",
      miniGoals: [],
      phaseSoundEnabled: true,
      phaseVoiceEnabled: false,
      voicePack: "system",
      discordRpcEnabled: true,
      appLockEnabled: false,
      allowedApps: [],
    };

    expect(intervalDurationsMs(settings)).toEqual({
      workMs: 25 * 60_000,
      breakMs: 5 * 60_000,
    });
    expect(getIntervalPhase(0, settings)).toMatchObject({
      phase: "work",
      phaseElapsedMs: 0,
      phaseRemainingMs: 25 * 60_000,
      cycleIndex: 0,
    });
    expect(getIntervalPhase(25 * 60_000, settings)).toMatchObject({
      phase: "break",
      phaseElapsedMs: 0,
      phaseRemainingMs: 5 * 60_000,
      cycleIndex: 0,
    });
    expect(getIntervalPhase(30 * 60_000, settings)).toMatchObject({
      phase: "work",
      phaseElapsedMs: 0,
      phaseRemainingMs: 25 * 60_000,
      cycleIndex: 1,
    });
    expect(timerLimitMs(settings)).toBeNull();
  });

  it("preserves cue toggles and defaults missing cue fields", () => {
    expect(
      normalizeTimerSettings({
        kind: "intervals",
        durationMinutes: 25,
        goal: "Stay focused",
        phaseSoundEnabled: false,
        phaseVoiceEnabled: true,
        voicePack: "calm-female",
      }),
    ).toMatchObject({
      phaseSoundEnabled: false,
      phaseVoiceEnabled: true,
      voicePack: "calm-female",
    });
    expect(
      normalizeTimerSettings({
        kind: "timer",
        durationMinutes: 45,
        goal: "Stay focused",
      }),
    ).toMatchObject({
      phaseSoundEnabled: true,
      phaseVoiceEnabled: true,
      voicePack: "calm-female",
    });
    // Regression: an explicit `phaseVoiceEnabled: false` used to be OR-ed with
    // `voicePack === "system"`, silently switching voice cues back on.
    expect(
      normalizeTimerSettings({
        kind: "intervals",
        durationMinutes: 25,
        phaseVoiceEnabled: false,
        voicePack: "system",
      }),
    ).toMatchObject({
      phaseVoiceEnabled: false,
    });
  });

  describe("isFocusAnalyticsEligible", () => {
    it("rejects untargeted or infinite sessions", () => {
      expect(isFocusAnalyticsEligible(null)).toBe(false);
      expect(isFocusAnalyticsEligible(undefined)).toBe(false);

      // Default settings with empty goal
      expect(
        isFocusAnalyticsEligible({
          kind: "intervals",
          goal: "",
          workDurationMinutes: 25,
          durationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(false);

      // Infinite mode should never count towards focus stats
      expect(
        isFocusAnalyticsEligible({
          kind: "infinite",
          goal: "",
          durationMinutes: null,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(false);

      // Even if infinite mode somehow has text, it remains ineligible because no duration is set
      expect(
        isFocusAnalyticsEligible({
          kind: "infinite",
          goal: "Relaxing with music",
          durationMinutes: null,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(false);
    });

    it("rejects sessions without a goal or with empty whitespace goal", () => {
      expect(
        isFocusAnalyticsEligible({
          kind: "timer",
          goal: "   ",
          durationMinutes: 30,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(false);

      expect(
        isFocusAnalyticsEligible({
          kind: "intervals",
          goal: "  \n\t  ",
          durationMinutes: 25,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(false);
    });

    it("accepts finite sessions with an active goal and positive minutes", () => {
      expect(
        isFocusAnalyticsEligible({
          kind: "timer",
          goal: "Finish project documentation",
          durationMinutes: 45,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(true);

      expect(
        isFocusAnalyticsEligible({
          kind: "intervals",
          goal: "Deep work session 1",
          durationMinutes: 25,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(true);
    });

    it("accepts sessions when subtasks/mini-goals are present even if main goal text is pending", () => {
      expect(
        isFocusAnalyticsEligible({
          kind: "intervals",
          goal: "",
          durationMinutes: 25,
          workDurationMinutes: 25,
          miniGoals: [
            { id: "g1", text: "Write intro paragraph", completed: false },
          ],
        }),
      ).toBe(true);
    });

    it("rejects timer mode if duration is zero or negative", () => {
      expect(
        isFocusAnalyticsEligible({
          kind: "timer",
          goal: "Test goal",
          durationMinutes: 0,
          workDurationMinutes: 25,
          miniGoals: [],
        }),
      ).toBe(false);
    });
  });
});
