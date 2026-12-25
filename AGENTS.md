# FocusFlow — AGENTS.md
> **For AI coding agents.** Read this file first before reading or editing any source file.
> It maps the entire codebase so you can navigate confidently without guessing.

---

## 1. What is FocusFlow?

A **desktop focus-music player** built with **Tauri 2 + React 19 + TypeScript**.
It lets the user play local music files or remote tracks (YouTube / Spotify / SoundCloud / TikTok) while running a focus timer with Gemini-generated subtasks (mini-goals). Think Brain.fm, self-hosted.

**Key UX ideas:**
- One calm landscape scene; the sun crosses the sky once per phase, a break swaps it for the moon.
- The countdown dominates. Everything else is quiet and fades while music plays.
- Optional AI subtasks (mini-goals) generated from the main goal.
- Extras stay one key away: background sounds, parked thoughts, statistics, themes.
- **The mini window comes first.** The app starts as a small window pinned on top in a corner of the screen, and stays like that most of the time. It has three sizes: large 360×420, small 300×136, pill 196×89.
- A companion (cat, fox, owl, capybara…) lives in the landscape: it reads while the user works, rests during breaks, reacts to petting and to being carried around, and says a few words now and then.

---

## 2. Stack

| Layer | Technology |
|---|---|
| Native shell | Tauri 2 (Rust) |
| Frontend | React 19, TypeScript |
| Build | Vite |
| CSS | Single vanilla CSS file (`src/styles.css`) — **no Tailwind** |
| Fonts | Figtree (UI), Outfit (digits), bundled via `@fontsource-variable` |
| Icons | Phosphor (MIT) paths, copied into `src/components/ui/iconShapes.ts` |
| AI | Google Gemini API (`VITE_GEMINI_API_KEY` in `.env.local`) |
| Tests | Vitest + Testing Library |
| Release builder | `node scripts/build-release.mjs` |

---

## 3. Directory tree (annotated)

```
focusflow/
├── src/
│   ├── App.tsx                    # Root component. Connects the hooks to FocusPlayer.
│   ├── main.tsx                   # Entry point: fonts, styles, theme before first paint.
│   ├── types.ts                   # ALL shared TypeScript types & defaults.
│   ├── styles.css                 # SINGLE global stylesheet; table of contents at the top.
│   │
│   ├── lib/                       # Pure logic — no React, no JSX
│   │   ├── signal.ts              # Tiny observable for values that change every second
│   │   ├── timer.ts               # Timer math, labels, progress, restart/skip targets
│   │   ├── themes.ts, color.ts    # Palettes, break ("nightfall") palette, CSS variables
│   │   ├── coverPalette.ts        # Dominant colours of a cover
│   │   ├── landscape.ts, sunPath.ts # Generated terrain and snow, position of the sun
│   │   ├── miniWindow.ts          # Sizes and corners of the mini window, layout sent to Rust
│   │   ├── window.ts, windowMenu.ts # Bridge to the native window, its right-click menu
│   │   ├── companion.ts, companionLines.ts # Moods, outfits and remarks of the companion
│   │   ├── companionSpot.ts, eggSpot.ts # Where the companion and the egg of the day are
│   │   ├── occasions.ts, keepsakes.ts # Special days; things found (localStorage)
│   │   ├── ambient.ts             # Background sounds: generator + Web Audio engine
│   │   ├── ambientWorker.ts       # Renders those sounds off the main thread
│   │   ├── preferences.ts         # Theme, motion, ambient levels (localStorage)
│   │   ├── thoughts.ts            # Parked thoughts (localStorage)
│   │   ├── analytics.ts           # Focus statistics, streak, daily goal
│   │   ├── audio.ts               # Track loading, Tauri FS, remote detection
│   │   ├── gemini.ts              # Gemini API client (mini-goals + track category)
│   │   ├── phaseCues.ts, voicePacks.ts # Voice / sound cues for timer phases
│   │   ├── profiles.ts, defaultTracks.ts, shuffle.ts, search.ts, format.ts
│   │   ├── autostart.ts           # Start together with Windows
│   │   └── appLock.ts, discord.ts # Not wired to the UI at the moment
│   │
│   ├── hooks/
│   │   ├── useAudioLibrary.ts     # Master hook: combines everything below for App
│   │   ├── useTimerEngine.ts, useAudioPlaybackEngine.ts, useTrackLibrary.ts
│   │   ├── useProfileManager.ts, useAnalyticsTracker.ts
│   │   ├── useSignal.ts           # useSignal / useSignalValue(signal, select)
│   │   ├── usePreferences.ts, useTheme.ts, useAmbient.ts, useThoughts.ts
│   │   ├── useMiniWindow.ts, useWindowDrag.ts # Size changes under a fade, dragging
│   │   ├── useCompanion.ts        # What the companion does and says
│   │   ├── useKeepsakes.ts, useDayMoment.ts, useSunglasses.ts, useClock.ts, useViewport.ts
│   │   └── useKeyboardShortcuts.ts, useIdleDetection.ts, usePresence.ts, useTrackCategory.ts
│   │
│   ├── components/
│   │   ├── scene/                 # Scene (sky, sun, terrain), SceneLife (everything alive), Surprises
│   │   ├── companion/             # Companion, CompanionFigure (drawings), Hat, motions
│   │   ├── player/                # Main screen
│   │   │   ├── FocusPlayer.tsx    # Shell; owns which panel is open
│   │   │   ├── MiniPlayer.tsx     # The two smallest windows: card and pill
│   │   │   ├── SessionClock.tsx   # Phase line + countdown (renders every second)
│   │   │   ├── ModeMenu.tsx       # Session kind, opened from the phase line
│   │   │   ├── GoalLine.tsx       # Inline main goal
│   │   │   ├── HeaderControls.tsx, FocusStatsBadge.tsx
│   │   │   ├── PlaybackControls.tsx, SeekBar.tsx, VolumeSlider.tsx, SpeedControl.tsx
│   │   │   └── TrackMetaDisplay.tsx, PlaylistTracksModal.tsx
│   │   ├── panels/                # Lazily loaded: menu, settings, companion, stats, ambient, thoughts, shortcuts
│   │   ├── hub/                   # HubPanel (library drawer), ProfileChips, WeeklyFocusChart
│   │   ├── library/               # MusicLibrary, TrackCard (one row), LibraryDropzone
│   │   ├── settings/              # TimerSettings ("Ustaw sesję"), GeminiApiKeySection
│   │   ├── tasks/MiniGoalChecklist.tsx
│   │   ├── audio/                 # Remote provider embeds (iframes), RemotePlayer dispatches
│   │   └── ui/                    # Sheet, TooltipHost, Icon, Toggle, Confetti, Thumbnail
│   │
│   └── test/                      # Shared Vitest/Testing Library setup
│
├── src-tauri/                     # Rust/Tauri native layer
│   └── src/mini_window.rs         # The window: corners, sizes, dragging, tray (+ mini_window/)
├── scripts/build-release.mjs      # Regenerates icons + builds portable .exe
├── release/                       # Build artifacts (git-ignored) — never edit by hand
├── docs/                          # Design notes (optional reading)
├── .env.example                   # Shows which env vars are needed
└── .env.local                     # Actual secrets — NEVER commit
```

---

## 4. Key files — what lives where

### `src/types.ts` — the single source of truth for types
- `Track` — a playable audio item (local file or remote provider)
- `TimerSettings` — all timer + AI goal config (kind, durations, goal text, miniGoals, userAboutMe, voice settings)
- `MiniGoal` — `{ id, text, completed }`
- `DEFAULT_TIMER_SETTINGS` — canonical default values for TimerSettings
- `PlaybackQueue` — union of "all" / "favorites" / "recent" / "genre"
- `FocusMode` — `"deep" | "energizing"`

### `src/lib/gemini.ts` — Gemini AI integration
- `generateMiniGoalsDetailed(goal, context, signal, clarificationAnswer)` — main function
  - Returns `{ improvedGoal?, miniGoals[], clarifyingQuestion? }`
  - **improvedGoal**: an AI-cleaned version of the user's work goal text
  - **miniGoals**: 3–5 actionable subtasks
  - **clarifyingQuestion**: asked when goal is ambiguous
- `MiniGoalContext` — carries `kind`, `workDurationMinutes`, `breakDurationMinutes`, `userAboutMe`
- `userAboutMe` is treated as **psychological context / AI memory** — NOT a task list.
  The prompt instructs Gemini to use it to empathetically adapt mini-goals.
- Max `userAboutMe` length: **4000 characters**
- `buildTrackCategoryPrompt` / `categorizeTrackWithStatus` — AI genre classification

### `src/lib/timer.ts` — pure timer math
- `normalizeTimerSettings(unknown)` — validates + normalizes all timer settings from storage
- `normalizeUserAboutMe(unknown)` — validates + trims to 4000 chars
- `normalizeMiniGoalText(unknown)` — trims + limits mini-goal text
- `createMiniGoals(string[])` — converts raw strings to `MiniGoal[]`
- `getIntervalPhase(elapsedMs, settings)` — returns current work/break phase state

### `src/hooks/useAudioLibrary.ts` — global stateful hook
- Owns: tracks list, currentTrack, isPlaying, volume, timer settings, mini-goals, profiles
- Returns `progress`, `duration` and `elapsed` as **signals**, not state
- Consumed only by `App.tsx` — props flow down to `FocusPlayer`

### `src/components/player/FocusPlayer.tsx` — main shell
- Renders `Scene`, header, centre (clock, goal, checklist), footer, panels, `TooltipHost`
- Owns UI state only: which panel is open, preferences, ambient levels, parked thoughts
- Does not subscribe to every tick; only `SessionClock`, `MiniPlayer`, `SeekBar` and `Scene` do
- `wantedView` is what should be on screen, `view` (from `useMiniWindow`) what is drawn; panels need room, so a tiny window grows for them and shrinks back

### `src/components/scene/SceneLife.tsx` — companion and finds
- Keeps remarks and reactions out of `FocusPlayer`, so a blink does not render the player
- `useCompanion` decides on mood, reaction and line; `Companion` draws them; gestures are one-off Web Animations in `motions.ts`

### `src-tauri/src/mini_window.rs` — the native window
- See section 8. `geometry.rs` is pure and tested, `native.rs` holds the Win32 calls, `native_elsewhere.rs` the fallback for other systems

### `src/components/settings/TimerSettings.tsx` — session panel
- The "Generate mini goals" button calls `generateMiniGoalsDetailed`
- On success: updates both the goal field (with `improvedGoal`) and the mini-goals list
- Edits are a draft; `handleApply` passes them up via `onChange`

### `src/components/library/MusicLibrary.tsx` — library body
- Tabs, search, drag & drop order (only in the unfiltered "Wszystkie" tab)
- The "Informacja o mnie" tab holds the `<textarea maxLength={4000}>` for `userAboutMe`

### `src/components/ui/Sheet.tsx` — every panel
- `variant`: `dialog`, `drawer` or `popover`; full-bleed in the mini window
- Owns backdrop, focus trap, Escape, focus restore and enter/exit motion

### `src/components/ui/TooltipHost.tsx` — the only tooltip
- Add `data-tip="…"` (and optionally `data-tip-key="L"`) to any element

---

## 5. State flow (simplified)

```
useAudioLibrary()  (hooks/useAudioLibrary.ts)
    │   signals: elapsed, progress, duration
    └─ App.tsx  [windowPinned state here]
         └─ FocusPlayer  [open panel, preferences, ambient, thoughts, keepsakes]
              ├─ Scene            ← elapsed (writes transforms directly)
              ├─ SceneLife        [companion, egg, stars, snow, confetti]
              ├─ MiniPlayer       ← elapsed (small and pill, instead of all below)
              ├─ SessionClock     ← elapsed
              ├─ GoalLine, MiniGoalChecklist
              ├─ PlaybackControls → SeekBar ← progress, duration
              └─ panels/*, HubPanel, TimerSettings  (lazy, inside Sheet)
```

**Rule:** anything that changes every second goes through a signal and is read with
`useSignalValue` in the smallest component that shows it.

---

## 6. AI / Gemini integration

| Feature | Location |
|---|---|
| Mini-goal generation | `src/lib/gemini.ts` → `generateMiniGoalsDetailed` |
| Mini-goal UI trigger | `src/components/settings/TimerSettings.tsx` → `requestMiniGoals` |
| improvedGoal applied | `TimerSettings.tsx` → `requestMiniGoals`: sets `goalDraft` + `draftSettings.goal` |
| userAboutMe storage | `TimerSettings.userAboutMe` field in `TimerSettings` type |
| userAboutMe UI | `MusicLibrary.tsx` → "Informacja o mnie" tab |
| Track genre AI | `src/lib/gemini.ts` → `categorizeTrackWithStatus` |

**Prompt design:** The Gemini prompt explicitly instructs the model that `userAboutMe` is psychological / contextual memory (not a literal task list), and to use it to reduce friction and adapt to the user's anxieties or role.

---

## 7. CSS architecture

Everything is in **`src/styles.css`** — vanilla CSS, no Tailwind, no preprocessor. The numbered sections are listed at the top of the file.

- Theme colours are CSS variables written by `applyPalette` (`src/lib/themes.ts`); `--ink-2`, `--line`, `--tint` and friends are derived with `color-mix`.
- `--pad` is the side padding inside sheets, `--gutter` the one of the main screen.
- The large mini window is the `max-width: 560px` block, the two smaller ones section 16. The shell carries `view-full`, `view-large`, `view-small` or `view-pill`.

**z-index (low → high):** scene 0, header/centre/footer and companion 1, speech bubble 2, remote player 3, `.menu` 10, `.sheet` 20, `.error-toast` 40, `.tooltip` 60

**Performance:** no continuous animations, `backdrop-filter` or large blurs on the main screen; they redraw the window on every frame.

---

## 8. The mini window

- **State:** `windowPinned: boolean` in `App.tsx` (always `true` at start); size, corner, snapping, gap and opacity are `Preferences`
- **Way down:** `miniLayout()` describes the window → `useMiniWindow` → `applyWindowLayout` → command `set_window_layout` (`null` = full window)
- **Way back:** event `mini-window` with `lifted` / `landed` and the corner it slid to → `onWindowCue`
- **Rust** (`src-tauri/src/mini_window.rs`) owns the position: it slides the window into the nearest corner, keeps it topmost, survives a change of screen or taskbar, and remembers everything in `window.json` in the app data folder. The window is created hidden and shown in its corner.
- **Dragging:** `useWindowDrag` turns a press that moves by 4 px into `drag_window`, so the window can be dragged by anything, buttons included. No `-webkit-app-region`.
- **Pill:** the window is larger than the pill, because the companion sits on top; `areas` cut the rest out, so clicks fall through.
- **Right click:** a native menu (`windowMenu.ts`), which may reach outside the window.
- **Closing** hides the app in the tray; „Zakończ” in the tray or in the menu quits.
- **Start with Windows:** `autostart.ts`, only in the release build; the switch is in the settings.

---

## 9. Commands reference

| Command | What it does |
|---|---|
| `npm run tauri dev` | Dev server + Tauri window |
| `npm run build` | Vite + tsc production build |
| `npm run typecheck` | `tsc --noEmit` only |
| `npm test` | Vitest (298 tests, 47 files) |
| `cargo test --lib` (in `src-tauri`) | Geometry and memory of the mini window |
| `npm run release:build` | Full release: icons + Rust + portable .exe |

**Test files live next to the files they test** (`src/lib/gemini.ts` → `src/lib/gemini.test.ts`), except component tests which live in `src/components/*.test.tsx`.

---

## 10. Environment variables

| Variable | Required | Description |
|---|---|---|
| `VITE_GEMINI_API_KEY` | Optional | Enables AI mini-goals and track genre classification |
| `VITE_GEMINI_MODEL` | Optional | Override Gemini model (default: `gemini-2.0-flash`) |

Set in `.env.local` (never committed). See `.env.example` for the template.

---

## 11. Common task recipes for AI agents

### Add a new setting to TimerSettings
1. Add field to `TimerSettings` interface in `src/types.ts`
2. Add default to `DEFAULT_TIMER_SETTINGS` in `src/types.ts`
3. Handle in `normalizeTimerSettings` in `src/lib/timer.ts`
4. Add UI in `src/components/settings/TimerSettings.tsx`
5. Pass through in `App.tsx` → `useAudioLibrary.ts` if needed

### Modify the Gemini prompt
- Edit the `prompt` array in `generateMiniGoalsDetailed` in `src/lib/gemini.ts`
- Update the `responseSchema` if adding new JSON fields
- Update `MiniGoalGenerationResult` interface if adding new return values
- Update `gemini.test.ts` if the expected prompt strings change

### Add a new CSS component
- Append styles to the appropriate section in `src/styles.css`
- Use existing CSS variable/token names for colors
- Do NOT use Tailwind or CSS modules

### Add or change a theme
- Palette and terrain: `THEMES` in `src/lib/themes.ts` (add the id to `ThemeId` in `src/types.ts`)
- `themes.test.ts` checks contrast for every theme, including its break version
- The settings panel lists themes automatically

### Add a panel
- Component in `src/components/panels/` (default export, uses `Sheet`), lazy import in `FocusPlayer.tsx`
- Menu entry in `MainMenu`, shortcut in `useKeyboardShortcuts.ts` and `ShortcutsPanel.tsx`

### Add a companion, hat or special day
- Companion: `CompanionKind` in `src/types.ts`, `COMPANIONS` in `src/lib/companion.ts`, a drawing in `CompanionFigure.tsx`, petting lines in `companionLines.ts`
- Special day: `occasions.ts` (hat, greeting, snow, fireworks); hats are drawn in `Hat.tsx`
- Remarks are short, kind and never about work left undone

### Add an icon
- Copy the paths from Phosphor into `iconShapes.ts` (duotone for places and things, bold for arrows and controls)

### Modify mini-goal behavior
- Generation: `src/lib/gemini.ts`
- UI (settings panel): `src/components/settings/TimerSettings.tsx`
- UI (main screen checklist): `src/components/tasks/MiniGoalChecklist.tsx`
- Data normalization: `src/lib/timer.ts`

---

## 12. Important constraints

- **No Tailwind** — vanilla CSS only
- **Single CSS file** — all styles in `src/styles.css`
- **`src/types.ts` is the type source of truth** — add new types there, not inline
- **Tests must pass** after any change: `npm test`
- **Typecheck must pass**: `npm run typecheck`
- **`userAboutMe` is AI memory, not a task list** — treat it as psychological context
- **The `mini-goal-input` has no focus border** — intentionally ultra-minimal
- The `release/FocusFlow-portable.exe` is a build artifact, do not manually edit
