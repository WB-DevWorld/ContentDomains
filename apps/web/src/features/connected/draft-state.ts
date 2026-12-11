export type DraftLoadChoice = "apply-server" | "keep-local" | "review-conflict";

/** A late draft read must not replace typing that happened while it was in flight. The same saved draft is not a conflict. */
export function draftLoadChoice(localMark: string, emptyMark: string, hasServerDraft: boolean, serverMark?: string): DraftLoadChoice {
  if (!hasServerDraft) return localMark === emptyMark ? "apply-server" : "keep-local";
  if (localMark === emptyMark || (serverMark !== undefined && localMark === serverMark)) return "apply-server";
  return "review-conflict";
}

/** Saved means this exact edit was acknowledged, not an older or newer one. */
export function draftSaveAcknowledged(savedMark: string, currentMark: string): boolean {
  return savedMark === currentMark;
}
