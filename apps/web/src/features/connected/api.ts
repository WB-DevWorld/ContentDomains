import { takeEarlyRead, whileWanted } from "./early-reads.ts";
import { sessionRequestEpoch } from "./session-recovery.ts";
import { noteShopShown } from "./shop-shown.ts";
import { askWhoItIs, purposeOf } from "./identity-gate.ts";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  /** The server's id for a failed request (M-067), shown so a member can quote it to support. */
  reference?: string;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.reference = errorReference(status, details);
  }
}

/** Shown when Matlao refuses a write because the account is doing it a lot (M-065). */
export const RATE_LIMITED_TEXT = "You’re doing that a lot. Please try again in a few minutes.";
export const DAY_LIMITED_TEXT = "You’ve reached the most you can do of this in one day. Please try again tomorrow.";

/** The `reference` of a 5xx answer, only when it is the safe shape the API issues. */
export function errorReference(status: number, body: unknown): string | undefined {
  if (status < 500 || !body || typeof body !== "object") return undefined;
  const value = (body as { reference?: unknown }).reference;
  return typeof value === "string" && /^[A-Za-z0-9-]{8,64}$/.test(value) ? value : undefined;
}

type Options = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; csrfToken?: string; signal?: AbortSignal; timeoutMs?: number; /** Let a small write finish when the page goes to the background or closes. */ keepalive?: boolean; };
/**
 * Every request to Matlao. When the server wants to know first that it is really this person who deletes
 * (M-219), the page asks, and the same request is sent again once they confirmed and pressed once more.
 */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  // Read now: a button that switches itself off while it works has lost the focus by the time of the answer.
  const from = typeof document === "undefined" ? null : document.activeElement;
  try { return await send<T>(path, options); }
  catch (error) {
    if (!(error instanceof ApiError) || error.code !== "deletion_check_required") throw error;
    const answer = askWhoItIs(purposeOf(path, options.method), csrfToken => send<T>(path, { ...options, csrfToken }), from);
    if (!answer) throw error;
    return await answer as T;
  }
}

async function send<T>(path: string, options: Options): Promise<T> {
  if (!path.startsWith("/api/") || /[\\\r\n]/.test(path)) throw new ApiError("This request is unavailable.", 400);
  const method = options.method ?? "GET";
  if (method !== "GET" && !options.csrfToken) throw new ApiError("Sign in again before saving this change.", 401);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-CSRF-Token"] = options.csrfToken!;
  // A late response from a superseded login must not expire the new session.
  const epoch = sessionRequestEpoch();
  const controller = new AbortController();
  const abort = () => controller.abort();
  let timedOut = false;
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, options.timeoutMs ?? 30000);
  try {
    const ask = () => fetch(path, {
      method, headers, credentials: "same-origin", cache: "no-store", redirect: "error",
      signal: controller.signal, ...(options.keepalive ? { keepalive: true } : {}),
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    // M-229: the page may have asked for this when it opened. One that was lost on the way is asked for again.
    const early = method === "GET" ? takeEarlyRead(path) : null;
    const response = early ? await whileWanted(early, controller.signal).catch(error => { if (controller.signal.aborted) throw error; return ask(); }) : await ask();
    noteShopShown(response.headers);
    // Authentication can fail at an ingress boundary with HTML or an empty body.
    // Signal it before decoding, and carry the initiating session generation.
    if (response.status === 401 && path !== "/api/auth/me" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("matlao:session-expired", { detail: { epoch } }));
    }
    if (response.status === 204) return undefined as T;
    let body: unknown;
    try { body = await response.json(); }
    catch (error) {
      if (controller.signal.aborted) throw error;
      if (response.status === 401) throw new ApiError("Your session has expired. Please sign in again.", 401);
      // A release restarts the API for a few seconds; the edge then answers 502/503/504 without JSON.
      if ([502, 503, 504].includes(response.status)) throw new ApiError("Matlao is updating. Please try again in a moment.", response.status);
      throw new ApiError("Matlao returned an unexpected response. Please try again.", response.status || 502);
    }
    if (!response.ok) {
      const details = body && typeof body === "object" ? body as { message?: unknown; error?: unknown; code?: string } : {};
      const nested = details.error && typeof details.error === "object" ? details.error as { message?: unknown; code?: string } : undefined;
      const candidate = typeof nested?.message === "string" ? nested.message : typeof details.message === "string" ? details.message : undefined;
      const code = nested?.code ?? details.code ?? (typeof details.error === "string" ? details.error : undefined);
      // M-065: a per-account write limit. One calm message, never the numbers.
      const message = response.status === 429 && code === "rate_limited" ? ((details as { period?: unknown }).period === "day" ? DAY_LIMITED_TEXT : RATE_LIMITED_TEXT) : code === "reauth_required" ? "Confirm it’s you first, then try again." : response.status < 500 && candidate && candidate.length <= 500 && !/[<>]/.test(candidate) ? candidate :
        response.status === 401 ? "Your session has expired. Please sign in again." :
        response.status === 403 ? "This account cannot make that change." :
        response.status === 404 ? "This item is unavailable." :
        response.status === 429 ? "Please wait a moment before trying again." : "This request could not be completed. Please try again.";
      if (response.status === 403 && code === "reauth_required" && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("matlao:password-check"));
      }
      throw new ApiError(message, response.status, code, body);
    }
    return body as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError" && options.signal?.aborted) throw error;
    if (timedOut) throw new ApiError("Matlao took too long to respond. Please try again.", 0, "request_timeout");
    throw new ApiError("We could not reach Matlao. Check your connection and try again.", 0, "connection_failed");
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}

export function errorText(error: unknown) {
  if (error instanceof ApiError && error.reference) return `${error.message} Reference: ${error.reference}`;
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

/** Separates the "Reference: <id>" that errorText adds, so it can be shown on its own line. */
export function splitReference(message: string): { text: string; reference?: string } {
  const match = /^(.*?)\s*Reference: ([A-Za-z0-9-]{8,64})$/s.exec(message);
  return match ? { text: match[1], reference: match[2] } : { text: message };
}
