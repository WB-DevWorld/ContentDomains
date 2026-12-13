import { sessionRequestEpoch } from "./session-recovery.ts";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Shown when Matlao refuses a write because the account is doing it a lot (M-065). */
export const RATE_LIMITED_TEXT = "You’re doing that a lot. Please try again in a few minutes.";

type Options = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; csrfToken?: string; signal?: AbortSignal; timeoutMs?: number };
export async function api<T>(path: string, options: Options = {}): Promise<T> {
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
    const response = await fetch(path, {
      method, headers, credentials: "same-origin", cache: "no-store", redirect: "error",
      signal: controller.signal,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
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
      throw new ApiError("Matlao returned an unexpected response. Please try again.", response.status || 502);
    }
    if (!response.ok) {
      const details = body && typeof body === "object" ? body as { message?: unknown; error?: unknown; code?: string } : {};
      const nested = details.error && typeof details.error === "object" ? details.error as { message?: unknown; code?: string } : undefined;
      const candidate = typeof nested?.message === "string" ? nested.message : typeof details.message === "string" ? details.message : undefined;
      const code = nested?.code ?? details.code ?? (typeof details.error === "string" ? details.error : undefined);
      // M-065: a per-account write limit. One calm message, never the numbers.
      const message = response.status === 429 && code === "rate_limited" ? RATE_LIMITED_TEXT : response.status < 500 && candidate && candidate.length <= 500 && !/[<>]/.test(candidate) ? candidate :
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
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
