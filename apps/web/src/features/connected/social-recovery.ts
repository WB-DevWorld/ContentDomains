import { ApiError } from "./api.ts";

export const unconfirmedSocialWrite = "We could not confirm whether this change was saved.";

/** A lost response is not evidence that the write failed or succeeded. */
export function uncertainSocialWrite(error: unknown): boolean {
  return error instanceof ApiError && (error.code === "request_timeout" || error.code === "connection_failed");
}
