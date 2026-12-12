import test from "node:test";
import assert from "node:assert/strict";
import type { ReviewPost, Session } from "../src/features/connected/contracts.ts";
import { acceptReviewVersion, createReviewActionController, createReviewDraft, reviewAuthorityKey, reviewVersionMatches } from "../src/features/connected/review-recovery.ts";

const moderator: Session = {
  user: { id: "person-one", displayName: "Reviewer" },
  account: { id: "account-one", displayName: "Reviewer", kind: "personal", plan: "Free" },
  csrfToken: "first-csrf",
  capabilities: { publishing: true, media: true, enquiries: true, commerce: false, promotions: false, organizationManagement: false, editorialReview: true },
};
const post: ReviewPost = {
  id: "post-one", accountId: "creator", version: 2, status: "needs_review", caption: "Source caption",
  createdAt: "2026-12-10T12:00:00.000Z", author: { id: "creator", displayName: "Creator" },
  media: [], narrationVisibility: "public", narration: { id: "audio", kind: "audio", status: "ready", transcript: "Existing transcript" },
};

test("editorial authority requires a current session and the current staff grant", () => {
  const key = reviewAuthorityKey(moderator, "authenticated", 5);
  assert.ok(key);
  for (const state of ["expired", "loading", "guest", "error"]) assert.equal(reviewAuthorityKey(moderator, state, 5), null);
  assert.equal(reviewAuthorityKey(null, "authenticated", 5), null);
  assert.equal(reviewAuthorityKey({ ...moderator, capabilities: { ...moderator.capabilities, editorialReview: false } }, "authenticated", 5), null);
  assert.notEqual(reviewAuthorityKey({ ...moderator, csrfToken: "fresh-csrf" }, "authenticated", 5), key);
  assert.notEqual(reviewAuthorityKey({ ...moderator, user: { ...moderator.user, id: "another-person" } }, "authenticated", 5), key);
  assert.notEqual(reviewAuthorityKey({ ...moderator, account: { ...moderator.account, id: "another-account" } }, "authenticated", 5), key);
  assert.notEqual(reviewAuthorityKey(moderator, "authenticated", 6), key);
  assert.equal(reviewAuthorityKey({ ...moderator, expiresAt: "2026-12-10T14:00:00Z" }, "authenticated", 5), key, "same-authority expiry extension does not discard or suspend an editor");
});

test("a newer server version cannot silently replace text or carry earlier attestations forward", () => {
  const initial = createReviewDraft(post);
  assert.equal(initial.transcript, "Existing transcript");
  const draft = { ...initial, transcript: "Unsent corrected transcript", article: "Unsent grounded article", facts: true, rights: true, accuracy: true, removalReason: "Saved decision note" };
  const latest = { ...post, version: 3, article: "Another reviewer's article", narration: { ...post.narration!, transcript: "Changed source" } };
  assert.equal(reviewVersionMatches(draft, post), true);
  assert.equal(reviewVersionMatches(draft, latest), false);
  assert.equal(reviewVersionMatches(draft, { id: "different-post", version: 2 }), false);
  const accepted = acceptReviewVersion(draft, latest);
  assert.deepEqual(accepted, { ...draft, version: 3, facts: false, rights: false, accuracy: false });
  assert.equal(draft.version, 2, "the original draft is not mutated by a background read");
  assert.throws(() => acceptReviewVersion(draft, { id: "different-post", version: 3 }));
});

function actionFixture() {
  let authority: { key: string; csrfToken: string } | null = { key: "current-authority", csrfToken: "first-csrf" };
  const busy: boolean[] = [], errors: unknown[] = [];
  let checks = 0;
  const controller = createReviewActionController({
    authority: () => authority, busy: value => busy.push(value), error: error => errors.push(error), recheck: () => { checks++; },
  });
  return { controller, busy, errors, checks: () => checks, setAuthority: (value: typeof authority) => { authority = value; } };
}

test("review decisions cannot start while locked and use the fresh CSRF only after explicit retry", async () => {
  const f = actionFixture();
  let sends = 0, accepted = 0;
  const tokens: string[] = [];
  const send = async (_signal: AbortSignal, csrf: string) => { sends++; tokens.push(csrf); return "published"; };
  f.setAuthority(null);
  await f.controller.run(send, () => { accepted++; });
  assert.equal(sends, 0);
  f.setAuthority({ key: "fresh-authority", csrfToken: "fresh-csrf" });
  assert.equal(sends, 0, "returning to an account never replays the write");
  await f.controller.run(send, () => { accepted++; });
  assert.deepEqual(tokens, ["fresh-csrf"]);
  assert.equal(accepted, 1);
});

test("hiding a reviewer aborts the request and ignores a transport that finishes anyway", async () => {
  const f = actionFixture();
  let finish!: (value: string) => void, signal!: AbortSignal;
  let accepted = 0;
  const pending = f.controller.run((requestSignal) => { signal = requestSignal; return new Promise<string>(resolve => { finish = resolve; }); }, () => { accepted++; });
  f.controller.cancel();
  assert.equal(signal.aborted, true);
  finish("published after browser interruption");
  await pending;
  assert.equal(accepted, 0);
  assert.deepEqual(f.busy, [true, false]);
  assert.equal(f.checks(), 0, "recovered resource effects perform the authoritative read, not a stale action callback");
});

test("new credentials, a different owner or lost staff authority fence a late response before rendering", async () => {
  for (const next of [null, { key: "new-authority", csrfToken: "fresh-csrf" }]) {
    const f = actionFixture();
    let finish!: (value: string) => void;
    let accepted = 0;
    const pending = f.controller.run(() => new Promise<string>(resolve => { finish = resolve; }), () => { accepted++; });
    f.setAuthority(next);
    finish("accepted under old authority");
    await pending;
    assert.equal(accepted, 0);
    assert.deepEqual(f.errors, []);
  }
});

test("an uncertain review response schedules a read, preserves the decision and never retries the write", async () => {
  const f = actionFixture();
  let sends = 0;
  const error = new Error("Connection ended after possible acceptance");
  await f.controller.run(async () => { sends++; throw error; }, () => assert.fail("unknown outcome must not be reported as published"));
  assert.equal(sends, 1);
  assert.equal(f.checks(), 1);
  assert.deepEqual(f.errors, [error]);
  assert.deepEqual(f.busy, [true, false]);
});

test("overlapping decisions are suppressed and a cancelled result cannot clear a newer busy action", async () => {
  const f = actionFixture();
  let finishOld!: (value: string) => void, finishNew!: (value: string) => void;
  let sends = 0, accepted = 0;
  const old = f.controller.run(() => { sends++; return new Promise<string>(resolve => { finishOld = resolve; }); }, () => { accepted++; });
  await f.controller.run(async () => { sends++; return "unexpected duplicate"; }, () => { accepted++; });
  assert.equal(sends, 1);
  f.controller.cancel();
  f.setAuthority({ key: "fresh-authority", csrfToken: "fresh-csrf" });
  const current = f.controller.run(() => { sends++; return new Promise<string>(resolve => { finishNew = resolve; }); }, () => { accepted++; });
  finishOld("old result"); await old;
  assert.deepEqual(f.busy, [true, false, true]);
  finishNew("new result"); await current;
  assert.equal(accepted, 1);
  assert.deepEqual(f.busy, [true, false, true, false]);
});
