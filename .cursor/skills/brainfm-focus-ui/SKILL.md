---
name: brainfm-focus-ui
description: Keeps the FocusFlow UI calm and minimal - a small window in the corner that comes first, one landscape scene, a dominant timer, a quiet companion, almost no visible text, explanations in data-tip tooltips. Use when building or editing FocusFlow UI, the mini window, player controls, panels, themes, the companion, tooltips or motion.
---

# FocusFlow UI

## Rules

1. The timer dominates. Everything else is quieter and steps back while music plays.
2. Keep visible text minimal and in Polish. Explanations, shortcuts, file names and folder paths belong in tooltips (`data-tip`).
3. Every interactive control has an `aria-label` or a visible label. Existing English `aria-label`s are test contracts; change them together with the tests.
4. Colour comes from the theme. Use the variables in `src/styles.css` (`--ink`, `--ink-2`, `--ink-3`, `--line`, `--tint`, `--accent`, `--panel`, `--hill-*`), never literal colours in components. New palettes go in `src/lib/themes.ts`; `themes.test.ts` checks their contrast, including the break version.
5. Every panel is a `Sheet` (`src/components/ui/Sheet.tsx`). It owns the backdrop, focus trap, Escape, focus restore and motion.
6. Check every layout: the full window (also around 850 px) and the three mini sizes. The mini window is what the user sees first and most of the time.
7. Do not copy Brain.fm branding, logos or assets. The product identity is FocusFlow.
8. Wszystko ma być płynne i spokojne: bez migotania, skoków układu i nagłych zmian.

## Mini window

- Small and pill show the clock and at most one line. Controls appear under the pointer or while nothing plays.
- Nothing may cover the clock: not the companion, its speech bubble, an egg, nor the sun.
- Everything stays reachable: right-click menu, shortcuts (`Z` size, `C` corner, `W` full window), double click to grow.
- In the two smallest sizes use a native `title`; the `data-tip` tooltip would not fit into the window.

## Companion

- It keeps company, it does not nag: short friendly remarks in Polish, rarely, never about unfinished work. Everything about it can be switched off.
- It looks up when the pointer comes near, and moves only now and then: one short gesture every several seconds, no loops.
- Finds and special days are quiet. Nobody has to know about them to use the app.

## Tooltips

```tsx
<button type="button" aria-label="Play" data-tip="Start" data-tip-key="Spacja">
  <Icon name="play" />
</button>
```

`TooltipHost` renders the one tooltip of the whole app. No wrapper components, no native `title` as the main help (except in the two smallest windows).

## Motion and performance

- `transform` and `opacity` only, 140-300 ms, `var(--ease)`. CSS, or one-off Web Animations for the companion and the size of the window.
- No continuously running animations and no `backdrop-filter` or large `blur()` on the main screen. They redraw the window on every frame, all day long.
- The scene moves once per second, written straight to the element (`Scene.tsx`).
- Values that change every second live in signals (`src/lib/signal.ts`). Subscribe with `useSignalValue` in the smallest component that shows them; never lift them into parent state.
- `prefers-reduced-motion` is handled globally at the end of `styles.css`.

## Anti-patterns

- Paragraphs of instructions on the main canvas
- Cards inside cards, borders around everything, uppercase eyebrow labels
- Neon on navy, purple gradients, emoji used as icons
- Demo content shown instead of the user's library
