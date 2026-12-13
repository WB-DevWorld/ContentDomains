"use client";

import { useCallback, useRef } from "react";

/**
 * For panels that open in place under a button. Closing one removes the control that had
 * focus, which drops keyboard and screen reader users back at the top of the page. `close`
 * hides the panel and returns focus to the button that opened it (M-084).
 */
export function useFocusReturn<T extends HTMLElement = HTMLButtonElement>(setOpen: (open: boolean) => void) {
  const trigger = useRef<T>(null);
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }, [setOpen]);
  return { trigger, close };
}
