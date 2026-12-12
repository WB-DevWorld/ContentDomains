import { ApiError } from "./api.ts";

export const unconfirmedSocialWrite = "We could not confirm whether this change was saved.";

/** A lost response is not evidence that the write failed or succeeded. */
export function uncertainSocialWrite(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "request_timeout" || error.code === "connection_failed");
}

export type SocialReadDecision = "apply" | "ignore" | "uncertain";

/**
 * A canonical read updates the screen only while the same attempt is current.
 * A missing read stays uncertain. A late read is ignored rather than guessed.
 */
export function socialReadDecision(stillCurrent: boolean, confirmed: unknown): SocialReadDecision {
  if (!stillCurrent) return "ignore";
  return confirmed == null ? "uncertain" : "apply";
}
