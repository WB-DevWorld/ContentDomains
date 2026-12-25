// Uncaught browser errors (M-126) go to /api/client-errors, which passes them to GlitchTip
// when the server has it set up. Only the error's type, message, stack and the page path are
// sent (never the query string or page content); at most MAX_PER_PAGE a page load, each
// message once, and nothing from browser extensions or other sites' scripts.

import { pageOfPath } from "../connected/readable-path.ts";

export const MAX_PER_PAGE = 5;
type Send = (body: string) => void;

export class ErrorReports {
  private sent = 0;
  private readonly seen = new Set<string>();
  private readonly send: Send;
  private readonly origin: string;
  constructor(send: Send, origin: string) { this.send = send; this.origin = origin; }

  /** True when the error was sent. */
  report(error: unknown, source?: string): boolean {
    if (this.sent >= MAX_PER_PAGE) return false;
    // Errors from extensions or scripts on other sites are not Matlao's.
    if (source && !source.startsWith(this.origin + "/")) return false;
    const type = error instanceof Error ? error.name : "Error";
    const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
    if (!message || /^(Script error\.?|ResizeObserver loop)/.test(message)) return false;
    const key = type + ":" + message;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.sent += 1;
    const stack = error instanceof Error && typeof error.stack === "string" ? error.stack.slice(0, 4000) : "";
    this.send(JSON.stringify({ type, message: message.slice(0, 300), stack, page: pageOfPath(location.pathname) }));
    return true;
  }
}

let shared: ErrorReports | null = null;
function reports(): ErrorReports {
  shared ??= new ErrorReports(body => {
    void fetch("/api/client-errors", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, credentials: "omit" }).catch(() => {});
  }, location.origin);
  return shared;
}

let started = false;
/** Listens for uncaught errors once per page. */
export function startErrorReports() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("error", event => { reports().report(event.error ?? event.message, event.filename || undefined); });
  window.addEventListener("unhandledrejection", event => { reports().report(event.reason); });
}

/** Reports an error a page's error screen caught (app/error.tsx, app/global-error.tsx).
 *  React keeps these from reaching window "error", so they are sent here, with the same
 *  limits and the same four fields: no page content, query string or account details. */
export function reportCaughtError(error: unknown) {
  if (typeof window === "undefined") return;
  reports().report(error);
}
