"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False on the server (and for the first client render during hydration), true
 * afterwards. Gating browser-only queries on this keeps server HTML and the
 * hydrated client identical, even when another component has already filled the
 * query cache before this subtree hydrates.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
