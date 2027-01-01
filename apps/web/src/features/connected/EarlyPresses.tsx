"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { FIELDS, pressedButton, type EarlyPress } from "./early-press";
import { useSession } from "./session";

/** A press waits this long for its button while the one before it is still being done. */
const WAIT_MS = 5_000;
const find = (press: EarlyPress) => {
  const button = pressedButton(press, [...document.querySelectorAll("button")], Date.now(), location.href);
  // Something opened over the page: what lies behind it is out of reach for the person too.
  const over = [...document.querySelectorAll("dialog[open],[aria-modal=true]")].filter(element => element.getClientRects().length > 0);
  return button && (over.length === 0 || over.some(element => element.contains(button))) ? button : null;
};

/** Does the presses that came before the page's scripts, once and in order: see early-press.ts. Stands after the content it is for. */
export function EarlyPresses() {
  const { status, checking } = useSession();
  const known = status !== "loading" && !checking;
  const presses = useRef<EarlyPress[]>([]);
  const started = useRef(false);
  // From here the page's own buttons work, so this must happen in the same moment: a press noted after it
  // would count twice.
  useLayoutEffect(() => {
    const watch = window.matlaoEarly;
    if (!watch) return;
    watch.stop();
    // A click that made React start is already being handled by the button itself.
    if (window.event?.type === "click" && watch.presses.at(-1)?.button?.contains(window.event.target as Node)) watch.presses.pop();
    if (watch.presses.length) presses.current = watch.presses;
    watch.presses = [];
    const forget = () => { presses.current = []; };
    // The next thing somebody presses comes after what they pressed before, so that is done first.
    const click = (event: MouseEvent) => {
      if (!event.isTrusted || !presses.current.length) return;
      if (event.target instanceof Element && event.target.closest(FIELDS)) return forget();
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("button,a") : null;
      if (!target) return;
      // The same button again is somebody who saw no answer yet: this press stands for the early one.
      const last = presses.current.at(-1)!;
      if (!target.hasAttribute("data-each-press") && find(last) === target) presses.current = presses.current.slice(0, -1);
      if (started.current) return;
      const waiting = presses.current;
      forget();
      for (const press of waiting) flushSync(() => { const button = find(press); if (button && !button.disabled) button.click(); });
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" || (event.key.length === 1 && event.key !== " ")) forget(); };
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("click", click, true); document.removeEventListener("keydown", key, true); };
  }, []);
  useEffect(() => {
    if (!known) return;
    let since = 0;
    // After the page has drawn itself for this visitor, and then after each press.
    const next = () => {
      const press = presses.current[0];
      if (!press) return;
      started.current = true;
      const button = find(press);
      since ||= Date.now();
      // Switched off while the press before it is being saved; a stepper is off because it can go no further.
      if (button?.disabled && !button.hasAttribute("data-each-press") && Date.now() - since < WAIT_MS) { timer = setTimeout(next, 50); return; }
      presses.current = presses.current.slice(1);
      since = 0;
      if (button && !button.disabled) button.click();
      timer = setTimeout(next, 50);
    };
    let timer = setTimeout(next, 50);
    return () => clearTimeout(timer);
  }, [known]);
  return null;
}
