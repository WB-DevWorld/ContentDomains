import test from "node:test";
import assert from "node:assert/strict";
import type { Session } from "../src/features/connected/contracts.ts";
import { advanceSessionRequestEpoch } from "../src/features/connected/session-recovery.ts";
import { socialReadDecision } from "../src/features/connected/social-recovery.ts";
import { isCurrentSocialScope, SocialAttempts, socialEventDetail, viewerScope } from "../src/features/connected/social-scope.ts";

function session(user = "person-a", account = "account-a"): Session {
  return {
    account: { id: account, displayName: "Member", kind: "personal", plan: "Free" },
    user: { id: user, displayName: "Member" }, csrfToken: "private-csrf-value",
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    capabilities: { publishing: true, media: true, enquiries: true, commerce: false, promotions: false, organizationManagement: false },
  };
}

function socialEvent(detail: unknown) {
  return Object.assign(new Event("matlao:save"), { detail });
}

test("public projection keys separate people, accounts and replacement sessions without exposing CSRF", () => {
  const a = session();
  const original = viewerScope(a);
  assert.doesNotMatch(original, /private-csrf-value/);
  assert.notEqual(original, viewerScope(null));
  assert.notEqual(original, viewerScope(session("person-b")));
  assert.notEqual(original, viewerScope(session("person-a", "account-b")));
  advanceSessionRequestEpoch();
  assert.notEqual(original, viewerScope(a));
  assert.equal(isCurrentSocialScope(original, a), false);
});

test("a completed mutation from old authority cannot update the replacement viewer", async () => {
  const a = session();
  const scope = viewerScope(a);
  let finish!: () => void;
  const response = new Promise<void>(resolve => { finish = resolve; });
  const delivered: string[] = [];
  let viewer: Session | null = a;
  const pending = response.then(() => {
    if (isCurrentSocialScope(scope, viewer)) delivered.push("saved-by-a");
  });
  advanceSessionRequestEpoch();
  viewer = session("person-b", "account-b");
  finish();
  await pending;
  assert.deepEqual(delivered, []);
  assert.equal(socialEventDetail(socialEvent({ scope, postId: "post", saved: true }), viewer), null);
});

test("social notifications require the current verified person, account and live session", () => {
  const a = session();
  const detail = { scope: viewerScope(a), postId: "post", saved: false };
  assert.deepEqual(socialEventDetail(socialEvent(detail), a), detail);
  assert.equal(socialEventDetail(socialEvent(detail), session("another-person", a.account.id)), null);
  assert.equal(socialEventDetail(socialEvent(detail), null), null);
  assert.equal(socialEventDetail(socialEvent(detail), { ...a, expiresAt: new Date(Date.now() - 1).toISOString() }), null);
  assert.equal(socialEventDetail(socialEvent({ postId: "post", saved: false }), a), null);
  assert.equal(socialEventDetail(socialEvent(null), a), null);
});

test("a canonical social read is ignored after navigation, a newer action, or a different person, account or session", () => {
  const member = session();
  const attempts = new SocialAttempts();
  attempts.observe("post-1", member);
  const read = attempts.begin();
  assert.ok(read);
  assert.equal(attempts.begin(), null);
  attempts.openForNewerAction(read);
  assert.equal(socialReadDecision(attempts.current(read), { liked: true }), "apply");
  assert.equal(socialReadDecision(attempts.current(read), null), "uncertain");

  const newer = attempts.begin();
  assert.ok(newer);
  assert.equal(read.controller.signal.aborted, true);
  assert.equal(socialReadDecision(attempts.current(read), { liked: true }), "ignore");
  assert.equal(socialReadDecision(attempts.current(newer), null), "uncertain");

  attempts.observe("post-2", member);
  assert.equal(socialReadDecision(attempts.current(newer), { saved: true }), "ignore");

  attempts.observe("post-2", session("person-b", member.account.id));
  const otherPerson = attempts.begin();
  assert.ok(otherPerson);
  attempts.observe("post-2", session("person-c", member.account.id));
  assert.equal(socialReadDecision(attempts.current(otherPerson), { following: true }), "ignore");

  attempts.observe("post-2", session("person-c", "account-b"));
  const otherAccount = attempts.begin();
  assert.ok(otherAccount);
  attempts.observe("post-2", session("person-c", "account-c"));
  assert.equal(socialReadDecision(attempts.current(otherAccount), { following: false }), "ignore");

  const current = session("person-c", "account-c");
  attempts.observe("post-2", current);
  const sameSession = attempts.begin();
  assert.ok(sameSession);
  advanceSessionRequestEpoch();
  attempts.observe("post-2", current);
  assert.equal(socialReadDecision(attempts.current(sameSession), { liked: true }), "ignore");

  const expired = session("person-c", "account-c");
  expired.expiresAt = new Date(Date.now() - 1).toISOString();
  attempts.observe("post-2", expired);
  assert.equal(attempts.begin(), null);
});
