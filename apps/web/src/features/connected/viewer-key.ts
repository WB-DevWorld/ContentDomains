// Which person a page is being shown to, apart from React so tests import it.
export type ViewerKey = { owner: string | null; turn: number };
export const NO_VIEWER: ViewerKey = { owner: null, turn: 0 };

/**
 * A new turn starts when a different account, or nobody, is confirmed. Finding out who the first
 * viewer is does not start one (that would repeat the page's reads), and neither does a session
 * renewal or a failed check: the same person keeps a half-typed form.
 */
export function nextViewer(before: ViewerKey, status: string, owner: string): ViewerKey {
  if (status === "loading" || status === "error" || before.owner === owner) return before;
  return { owner, turn: before.owner === null ? before.turn : before.turn + 1 };
}
