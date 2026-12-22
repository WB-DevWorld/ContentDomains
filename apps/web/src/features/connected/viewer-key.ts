// Which person a page is being shown to, apart from React so tests import it.
export type ViewerKey = { owner: string | null; turn: number };
export const NO_VIEWER: ViewerKey = { owner: null, turn: 0 };

/**
 * A new turn starts when a different account is confirmed. Finding out who the first viewer is does
 * not start one (that would repeat the page's reads), and neither does a renewal, a failed check or
 * a session that ran out: the page still has to say so, and the same person keeps a half-typed form.
 * While nobody is signed in the page itself hides what needs an account.
 */
export function nextViewer(before: ViewerKey, status: string, owner: string): ViewerKey {
  if ((status !== "authenticated" && status !== "guest") || before.owner === owner) return before;
  return { owner, turn: before.owner === null ? before.turn : before.turn + 1 };
}
