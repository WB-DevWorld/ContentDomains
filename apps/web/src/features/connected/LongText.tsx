"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import "./offer.css";

/** Before the browser has measured it (and on the server): about fifty letters fit on a line. */
const mayBeLong = (text: string) => text.split("\n").reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / 50)), 0) > 4;

/**
 * Words somebody wrote, at most four lines of them until asked for more. The button stands there only
 * when something is cut off, and stays the same button, so the keyboard keeps its place.
 */
export function LongText({ text, about, className = "" }: { text: string; /** What the words are about, for screen readers. */ about: string; className?: string }) {
  const id = useId();
  const words = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(() => mayBeLong(text));
  useLayoutEffect(() => {
    const element = words.current;
    if (!element || open) return;
    let gone = false;
    // In a closed tab it has no height yet: it is measured when the tab opens.
    // Its height is taken with and without the limit. scrollHeight alone is not enough: Safari 27.2 leaves out
    // the lines the limit hides, and then nobody could read on.
    const measure = () => {
      const short = element.clientHeight;
      if (gone || !short) return;
      element.classList.remove("is-short");
      const whole = element.clientHeight;
      element.classList.add("is-short");
      setLong(whole > short + 1);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    void document.fonts?.ready.then(measure);
    return () => { gone = true; watcher.disconnect(); };
  }, [text, open]);
  function toggle() {
    setOpen(!open);
    // After a long text the button is far above: bring the start of the words back with it.
    if (open) requestAnimationFrame(() => words.current?.scrollIntoView({ block: "nearest" }));
  }
  return <div className="ct-long-text">
    <p ref={words} id={id} className={className + " ct-preserve-text" + (open ? "" : " is-short")}>{text.trim()}</p>
    {(long || open) && <button type="button" className="ct-text-button" aria-expanded={open} aria-controls={id} onClick={toggle}>{open ? "Show less" : "Read more"}<span className="sf-sr"> about {about}</span></button>}
  </div>;
}
