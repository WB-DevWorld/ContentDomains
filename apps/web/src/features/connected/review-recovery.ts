import type { ReviewPost, Session } from "./contracts";

export type ReviewDraft = {
  postId: string; version: number; transcript: string; article: string;
  facts: boolean; rights: boolean; accuracy: boolean; removalReason: string;
};

export function createReviewDraft(post: ReviewPost): ReviewDraft {
  return {
    postId: post.id, version: post.version, transcript: post.narration?.transcript ?? "", article: post.article ?? "",
    facts: false, rights: false, accuracy: false, removalReason: "",
  };
}

export function reviewVersionMatches(draft: ReviewDraft, post: Pick<ReviewPost, "id" | "version">): boolean {
  return draft.postId === post.id && draft.version === post.version;
}

/** Only an explicit reviewer action adopts a newer version. Its text is not discarded. */
export function acceptReviewVersion(draft: ReviewDraft, post: Pick<ReviewPost, "id" | "version">): ReviewDraft {
  if (draft.postId !== post.id) throw new Error("A review draft belongs to one post.");
  return { ...draft, version: post.version, facts: false, rights: false, accuracy: false };
}

/** An unchanged /me poll does not invalidate work; lost authority or new CSRF does. */
export function reviewAuthorityKey(session: Session | null, status: string, epoch: number): string | null {
  if (status !== "authenticated" || !session?.capabilities.editorialReview) return null;
  return JSON.stringify([session.user.id, session.account.id, session.csrfToken, epoch]);
}

type Authority = { key: string; csrfToken: string } | null;
type ReviewActionOptions = {
  authority(): Authority;
  busy(value: boolean): void;
  error(error: unknown): void;
  recheck(): void;
};

/** Aborting transport is not proof that a decision failed. Re-read; never replay it. */
export function createReviewActionController(options: ReviewActionOptions) {
  let active: AbortController | null = null;
  return {
    async run<T>(send: (signal: AbortSignal, csrfToken: string) => Promise<T>, accepted: (result: T) => void): Promise<void> {
      const authority = options.authority();
      if (!authority || active) return;
      const operation = new AbortController();
      active = operation;
      options.busy(true);
      const current = () => active === operation && !operation.signal.aborted && options.authority()?.key === authority.key;
      try {
        const result = await send(operation.signal, authority.csrfToken);
        if (current()) accepted(result);
      } catch (error) {
        if (current()) { options.error(error); options.recheck(); }
      } finally {
        if (active === operation) { active = null; options.busy(false); }
      }
    },
    cancel() {
      active?.abort();
      active = null;
      options.busy(false);
    },
  };
}
