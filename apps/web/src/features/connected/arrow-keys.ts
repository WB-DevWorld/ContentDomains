import type { KeyboardEvent } from "react";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Tabs and radio buttons drawn as buttons are one stop for the Tab key; the arrows, Home and End
 * move inside them and choose, as screen readers announce (M-213). Put this on the element with
 * role="tablist" or "radiogroup", and tabIndex 0 on the chosen item and -1 on the others.
 * Items folded away are passed over.
 */
export function arrowKeys(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const tabs = event.currentTarget.getAttribute("role") === "tablist";
  // A row of tabs leaves up and down to the page, which scrolls with them.
  if (tabs && (event.key === "ArrowUp" || event.key === "ArrowDown")) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>(tabs ? '[role="tab"]' : '[role="radio"]')].filter(item => item.getClientRects().length > 0);
  const at = items.indexOf(event.target as HTMLElement);
  const step = STEP[event.key];
  const to = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : step ? (at + step + items.length) % items.length : -1;
  if (at < 0 || to < 0) return;
  event.preventDefault();
  items[to]!.focus();
  items[to]!.click();
}
