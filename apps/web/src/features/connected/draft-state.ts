export type DraftLoadChoice = "apply-server" | "keep-local" | "review-conflict";
export type DraftAbsenceChoice = "review-discarded" | "keep-local";

/** A late draft read must not replace typing that happened while it was in flight. The same saved draft is not a conflict. */
export function draftLoadChoice(localMark: string, emptyMark: string, hasServerDraft: boolean, serverMark?: string): DraftLoadChoice {
  if (!hasServerDraft) return localMark === emptyMark ? "apply-server" : "keep-local";
  if (localMark === emptyMark || (serverMark !== undefined && localMark === serverMark)) return "apply-server";
  return "review-conflict";
}

/** A tab that already held a saved draft must not insert that draft again after it is gone. */
export function draftAbsenceChoice(localMark: string, emptyMark: string, knownGeneration: boolean): DraftAbsenceChoice {
  if (knownGeneration && localMark !== emptyMark) return "review-discarded";
  return "keep-local";
}

/** Saved means this exact edit was acknowledged, not an older or newer one. */
export function draftSaveAcknowledged(savedMark: string, currentMark: string): boolean {
  return savedMark === currentMark;
}
