"use client";
import { useEffect, useRef } from "react";

/** What was just done, where the button that did it is gone: it is read out and takes the keyboard's place (M-084). */
export function Receipt({ words }: { words: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!words) return;
    const frame = requestAnimationFrame(() => line.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [words]);
  return words ? <p ref={line} className="ct-success-text" role="status" tabIndex={-1}>{words}</p> : null;
}
