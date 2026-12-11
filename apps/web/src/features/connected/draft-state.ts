export type DraftLoadChoice = "apply-server" | "keep-local" | "review-conflict";

/** A late draft read must not replace typing that happened while it was in flight. */
export function draftLoadChoice(localMark: string, emptyMark: string, hasServerDraft: boolean): DraftLoadChoice {
  if (localMark === emptyMark) return "apply-server";
  return hasServerDraft ? "review-conflict" : "keep-local";
}

/** Saved means this exact edit was acknowledged, not an older or newer one. */
export function draftSaveAcknowledged(savedMark: string, currentMark: string): boolean {
  return savedMark === currentMark;
}
