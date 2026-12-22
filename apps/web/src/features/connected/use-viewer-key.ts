"use client";
import { useEffect, useRef } from "react";
import { useSession } from "./session";
import { NO_VIEWER, nextViewer } from "./viewer-key";

/**
 * The `key` for a page that holds one person's things: their bag, address, messages, Undo. When the
 * account changes on an open page, React starts the page afresh, so nothing typed, loaded or still
 * on its way for one person reaches the next.
 */
export function useViewerKey(): number {
  const { session, status } = useSession();
  const viewer = useRef(NO_VIEWER);
  viewer.current = nextViewer(viewer.current, status, session ? JSON.stringify([session.user.id, session.account.id]) : "nobody");
  return viewer.current.turn;
}

/** Whether this page is still the one on screen, for a late answer that would move the person elsewhere. */
export function useStillHere(): () => boolean {
  const here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  return () => here.current;
}
