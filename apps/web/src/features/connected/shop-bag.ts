import { ApiError, errorText } from "./api.ts";

/**
 * What to say when "Add to bag" got no answer (EA-191). It may have been added all the same, so the bag
 * is read again beside this, and the person looks at the number before pressing once more.
 */
export function notAddedText(error: unknown): string {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500)
    ? "We couldn’t confirm that this was added. Before you add it again, check the number in your bag."
    : errorText(error);
}
