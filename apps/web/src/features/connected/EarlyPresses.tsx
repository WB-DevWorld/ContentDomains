"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { pressedButton, type EarlyPress } from "./early-press";
import { useSession } from "./session";

/** Does the press that came before the page's scripts, once: see early-press.ts. Stands after the content it is for. */
export function EarlyPresses() {
  const { status, checking } = useSession();
  const known = status !== "loading" && !checking;
  const press = useRef<EarlyPress | null>(null);
  // From here the page's own buttons work, so this must happen in the same moment: a press noted after it
  // would count twice. Whatever the person does next counts instead of the early press.
  useLayoutEffect(() => {
    const watch = window.matlaoEarly;
    if (!watch) return;
    watch.stop();
    // A click that made React start is already being handled by the button itself.
    if (watch.press && window.event?.type !== "click") press.current = watch.press;
    watch.press = null;
    const forget = () => { press.current = null; };
    const own = ["click", "keydown"] as const;
    for (const kind of own) document.addEventListener(kind, forget, true);
    return () => { for (const kind of own) document.removeEventListener(kind, forget, true); };
  }, []);
  useEffect(() => {
    if (!known) return;
    // After the page has drawn itself for this visitor.
    const soon = setTimeout(() => {
      const early = press.current;
      press.current = null;
      if (early) pressedButton(early, [...document.querySelectorAll("button")], Date.now(), location.href)?.click();
    }, 50);
    return () => clearTimeout(soon);
  }, [known]);
  return null;
}
