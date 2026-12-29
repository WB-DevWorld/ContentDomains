/** Folded away in a closed <details>, whose own summary stays in sight. */
function folded(element: Element): boolean {
  for (let box = element.parentElement?.closest("details:not([open])"); box; box = box.parentElement?.closest("details:not([open])")) {
    if (!box.querySelector(":scope > summary")?.contains(element)) return true;
  }
  return false;
}

/** Whether the element can be seen and focused. Browsers still give folded content a place on the page, so its boxes alone do not tell. */
export const shown = (element: Element) => element.getClientRects().length > 0 && !folded(element);
