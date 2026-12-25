import { useSyncExternalStore } from "react";
import type { Signal } from "../lib/signal";

export function useSignal<T>(signal: Signal<T>): T {
  return useSyncExternalStore(signal.subscribe, signal.get, signal.get);
}

/**
 * Subscribes to a value derived from a signal. The component re-renders only
 * when the derived value changes, so `select` must return a primitive.
 */
export function useSignalValue<T, R extends string | number | boolean | null>(
  signal: Signal<T>,
  select: (value: T) => R,
): R {
  const getSnapshot = () => select(signal.get());
  return useSyncExternalStore(signal.subscribe, getSnapshot, getSnapshot);
}
