"use client";
import { useEffect, useRef, useState } from "react";

/**
 * What the server last said about one viewer's own things (a bag, a saved list), kept on the page
 * between reads. It belongs to the scope that asked for it (viewerScope): another account or a
 * visitor on the same open page never sees it, and an answer that lands after the viewer changed
 * is dropped. `set` and `mine` remember the viewer of the render they were taken from.
 */
export function useOwned<T>(scope: string, loaded: T | null) {
  const [kept, setKept] = useState<{ scope: string; value: T | null } | null>(null);
  const now = useRef(scope);
  now.current = scope;
  useEffect(() => { setKept({ scope, value: loaded }); }, [scope, loaded]);
  const mine = () => now.current === scope;
  const set = (value: T | null) => { if (mine()) setKept({ scope, value }); };
  return [kept?.scope === scope ? kept.value : null, set, mine] as const;
}
