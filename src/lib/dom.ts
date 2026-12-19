/**
 * Shared DOM predicates for overlay keyboard handling.
 *
 * Every dismissible overlay (hub, cheatsheet, playlist modal, mobile menu)
 * installs its own Escape / Tab handling, and each one used to spell this test
 * out differently. Two of them ignored it entirely, so pressing Escape inside
 * the hub's "Informacje o mnie" textarea closed the whole hub and threw away
 * every unsaved field in it — while the Timer Settings dialog, which honours
 * the same rule, did not. One shared predicate keeps the behaviour uniform.
 */

/**
 * Minimal shape shared by the native `KeyboardEvent` and React's synthetic
 * `KeyboardEvent<T>`, so one predicate serves both the `window`-level global
 * shortcut listener and the per-component `onKeyDown` handlers.
 */
interface KeyEventLike {
  key: string;
  defaultPrevented: boolean;
  target: EventTarget | null;
}

/** True when the event originated in a field that consumes plain keystrokes. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

/**
 * True when the overlay should NOT act on an Escape keypress.
 *
 * `defaultPrevented` means a focused field already claimed Escape (to cancel
 * its own edit), and an input target means it may claim it on the next
 * keystroke — closing the overlay in either case destroys unrelated unsaved
 * state.
 */
export function shouldIgnoreEscape(event: KeyEventLike): boolean {
  return event.defaultPrevented || isTextEntryTarget(event.target);
}
