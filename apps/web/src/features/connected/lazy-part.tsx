"use client";
import { useCallback, useEffect, useState, type ComponentType } from "react";

/**
 * A part of a page whose code loads only when it is shown (M-180). Unlike `next/dynamic`, a load that
 * fails never reaches the page's error screen, which would take the whole post away on a weak
 * connection: with a `failed` text the person sees it and can try again, without one nothing shows.
 */
export function lazyPart<Props extends object>(load: () => Promise<ComponentType<Props>>, failed?: string, waiting?: string) {
  let loaded: ComponentType<Props> | null = null;
  return function LazyPart(props: Props) {
    const [Part, setPart] = useState<ComponentType<Props> | null>(() => loaded);
    const [missed, setMissed] = useState(false);
    const start = useCallback(() => {
      setMissed(false);
      load().then(part => { loaded = part; setPart(() => part); }, () => setMissed(true));
    }, []);
    useEffect(() => { if (!loaded) start(); }, [start]);
    if (Part) return <Part {...props} />;
    if (missed) return failed ? <p className="ct-field-note" role="status">{failed} <button type="button" className="ct-text-button" onClick={start}>Try again</button></p> : null;
    return waiting ? <p className="ct-field-note">{waiting}</p> : null;
  };
}
