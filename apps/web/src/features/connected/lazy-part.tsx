"use client";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { reportCaughtError } from "@/features/analytics/error-reports";

/**
 * A part of a page whose code loads only when it is shown (M-180). Unlike `next/dynamic`, a load that
 * fails never reaches the page's error screen, which would take the whole post away on a weak
 * connection: with a `failed` text the person sees it and can try again, without one nothing shows.
 * A failure is reported like any other browser error, because nobody else would hear of it.
 */
export function lazyPart<Props extends object>(load: () => Promise<ComponentType<Props>>, failed?: string, waiting?: string) {
  let loaded: ComponentType<Props> | null = null;
  return function LazyPart(props: Props) {
    const [Part, setPart] = useState<ComponentType<Props> | null>(() => loaded);
    const [state, setState] = useState<"loading" | "missed" | "again">("loading");
    const arrived = useRef<HTMLDivElement>(null);
    const start = useCallback(() => {
      load().then(part => { loaded = part; setPart(() => part); }, error => { setState("missed"); reportCaughtError(error); });
    }, []);
    useEffect(() => { if (!loaded) start(); }, [start]);
    // The button the person pressed is gone once the part is there: keep their place on the page,
    // unless they have gone on to something else, such as writing a comment.
    useEffect(() => { if (Part && state === "again" && (!document.activeElement || document.activeElement === document.body)) arrived.current?.focus({ preventScroll: true }); }, [Part, state]);
    if (Part) return state === "again" ? <div ref={arrived} tabIndex={-1} style={{ outline: "none" }}><Part {...props} /></div> : <Part {...props} />;
    if (state === "loading") return waiting ? <p className="ct-field-note">{waiting}</p> : null;
    if (!failed) return null;
    // The note and its button stay while it loads again, so focus stays on the button.
    const busy = state === "again";
    return <p className="ct-field-note" role="status">{busy ? "Loading…" : failed} <button type="button" className="ct-text-button" aria-disabled={busy} onClick={() => { if (!busy) { setState("again"); start(); } }}>Try again</button></p>;
  };
}
