/**
 * M-229: a member's page asks for its first answers itself, as soon as it arrives, instead of after its scripts
 * have been fetched and started. Each answer goes to the page's own request for exactly that address (api.ts),
 * once. The browser asks with its own sign-in as always: nothing about a member is read on the web server.
 */
declare global { interface Window { matlaoReads?: { at: number; answers: Record<string, Promise<Response>> } } }

/** Later than this an answer may be out of date, and the page asks again. */
export const EARLY_READ_MS = 15_000;

/** Runs only when the page opens, not on a move inside the app. With words behind the address the page may want something else. */
export function earlyReadsScript(paths: readonly string[], { plainAddress = false } = {}): string {
  const list = JSON.stringify(paths).replace(/</g, "\\u003c");
  return `(function(){${plainAddress ? "if(location.search)return;" : ""}var answers={};${list}.forEach(function(path){var p=answers[path]=fetch(path,{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error"});p.catch(function(){})});window.matlaoReads={at:Date.now(),answers:answers}})()`;
}

/** Waits for an answer that cannot be called back, for as long as somebody wants it. */
export function whileWanted<T>(answer: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const leave = () => reject(new DOMException("No longer wanted.", "AbortError"));
    if (signal.aborted) return leave();
    signal.addEventListener("abort", leave, { once: true });
    answer.then(resolve, reject).finally(() => signal.removeEventListener("abort", leave));
  });
}

/** The answer on its way for this address, if the page asked for it when it opened. */
export function takeEarlyRead(path: string, now = Date.now()): Promise<Response> | null {
  const reads = typeof window === "undefined" ? undefined : window.matlaoReads;
  if (!reads || !Object.hasOwn(reads.answers, path)) return null;
  const answer = reads.answers[path];
  delete reads.answers[path];
  return now - reads.at < EARLY_READ_MS ? answer : null;
}
