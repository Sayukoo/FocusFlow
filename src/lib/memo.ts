/**
 * Shallow prop comparison used by the custom `memo()` comparators of overlays
 * that stay MOUNTED while hidden.
 *
 * The hub drawer and the mobile sheet deliberately keep their subtree mounted
 * when closed (unmounting tore down unsaved drafts, the active tab and the
 * genre filter — see HubPanel). That makes them permanently mounted, and the
 * default `memo()` shallow compare then treats the analytics store — a brand
 * new object every second while a focus session ticks — as a change and
 * re-renders the entire hidden subtree once per second for nothing.
 *
 * The comparators that use this skip data-only props while the overlay is
 * closed, and fall back to "always re-render" the moment it opens.
 */
export function shallowEqualExcept(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  ignored: readonly string[],
): boolean {
  const ignoredKeys = new Set(ignored);

  let comparedKeys = 0;
  for (const key of Object.keys(next)) {
    if (ignoredKeys.has(key)) continue;
    comparedKeys += 1;
    // Object.is (not ===) so NaN props compare equal to themselves.
    if (!Object.is(previous[key], next[key])) return false;
  }

  let previousKeys = 0;
  for (const key of Object.keys(previous)) {
    if (!ignoredKeys.has(key)) previousKeys += 1;
  }

  // Catches a prop that was added or removed entirely.
  return previousKeys === comparedKeys;
}
