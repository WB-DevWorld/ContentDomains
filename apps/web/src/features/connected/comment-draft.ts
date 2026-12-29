// A comment refused because the sign-in had ended, kept in this tab until its writer is back (M-196).
const PREFIX = "matlao:comment-draft:";
type Kept<Target> = { account: string; body: string; replyTo: Target | null };

export function keepComment<Target>(postId: string, draft: Kept<Target>): boolean {
  try { sessionStorage.setItem(PREFIX + postId, JSON.stringify(draft)); return true; }
  catch { return false; } // Storage is off: the comment stays in the box while the page is open.
}

export function commentIsKept(postId: string): boolean {
  try { return sessionStorage.getItem(PREFIX + postId) !== null; } catch { return false; }
}

/** Hands the comment back once, and only to the account that wrote it. Anyone else's visit removes it. */
export function takeComment<Target>(postId: string, account: string): Kept<Target> | null {
  try {
    const text = sessionStorage.getItem(PREFIX + postId);
    sessionStorage.removeItem(PREFIX + postId);
    const draft = text ? JSON.parse(text) as Kept<Target> : null;
    return draft?.account === account && typeof draft.body === "string" ? draft : null;
  } catch { return null; }
}

/** Signing out leaves no unsent words for the next person. */
export function clearComments() {
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key); } catch { /* nothing kept */ }
}
