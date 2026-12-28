"use client";
import { createContext, useContext, type ReactNode } from "react";
import { EarlyPresses } from "./EarlyPresses";

/**
 * The first answers a page needs, sent inside the page itself (M-175), so a visitor sees the
 * content before any script has run. Each part is keyed by the address its own useResource asks
 * for, and holds only what the API gives a signed-out visitor (see public-reads.ts).
 */
export type FirstParts = [path: string, data: unknown][];
/** Younger than this, a part is used as it is; older (the browser's Back), it shows while a new read runs. */
export const FIRST_FRESH_MS = 30_000;

const Context = createContext<FirstParts>([]);
const firstSeen = new WeakMap<FirstParts, number>();

export function FirstData({ parts, children }: { parts: FirstParts; children: ReactNode }) {
  return <Context.Provider value={parts}>{children}<EarlyPresses /></Context.Provider>;
}

/** The part sent for exactly this address, if there is one. */
export function useFirstPart(path: string | null): { data: unknown; fresh: () => boolean } | null {
  const parts = useContext(Context);
  const part = path === null ? undefined : parts.find(([address]) => address === path);
  if (!part) return null;
  return { data: part[1], fresh: () => {
    const now = Date.now();
    if (!firstSeen.has(parts)) firstSeen.set(parts, now);
    return now - firstSeen.get(parts)! < FIRST_FRESH_MS;
  } };
}
