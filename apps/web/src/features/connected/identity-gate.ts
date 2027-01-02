// Between a request the server holds back and the question on the page (M-219). `api` hands over the request;
// the question (IdentityCheck) answers with its result, or refuses when the person changes their mind.

/** What the person is about to do: it decides the words of the question. */
export type Purpose = "item" | "account" | "page" | "setting" | "move";
export type Attempt = (csrfToken: string) => Promise<unknown>;
/** `from` is the control that was pressed: it has the focus again when the person leaves the question. */
type Question = (purpose: Purpose, attempt: Attempt, from: Element | null) => Promise<unknown>;

export function purposeOf(path: string, method?: string): Purpose {
  if (path === "/api/auth/deletion-check") return "setting";
  if (/^\/api\/auth\/organizations\/[^/]+\/profile$/.test(path)) return "move";
  return path === "/api/me/deletion" && method === "POST" ? "account" : "item";
}

let question: Question | null = null;
/** The page's question, while it is there. Returns how to take it away. */
export function answerWith(next: Question) {
  question = next;
  return () => { if (question === next) question = null; };
}
const reads = new Set<() => void>();
/**
 * After a new sign-in the page reads itself again, and that answer can be older than the deletion the person
 * just confirmed. So what is on the page is read once more when the deletion is through. Returns how to stop.
 */
export function readAfterRemoval(again: () => void) {
  reads.add(again);
  return () => { reads.delete(again); };
}
export function removalConfirmed() { for (const again of [...reads]) again(); }

/** Null when no page can ask, so the caller shows the refusal itself. */
export const askWhoItIs = (purpose: Purpose, attempt: Attempt, from: Element | null) => question?.(purpose, attempt, from) ?? null;
