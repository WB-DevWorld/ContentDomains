import { useEffect, useRef } from "react";

/**
 * Keeps words typed before the page's scripts arrived (M-196). The server sends search boxes ready
 * to type in; on a slow connection React starts later with an empty box of its own, and wiped them.
 * Put the ref on the box and place the call after effects that set the same text.
 */
export function useEarlyText(take: (text: string) => void) {
  const box = useRef<HTMLInputElement>(null);
  const first = useRef(take);
  useEffect(() => { if (box.current?.value) first.current(box.current.value); }, []);
  return box;
}
