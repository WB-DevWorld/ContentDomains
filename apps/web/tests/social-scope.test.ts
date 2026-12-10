import test from "node:test";
import assert from "node:assert/strict";
import type { Session } from "../src/features/connected/contracts.ts";
import { advanceSessionRequestEpoch } from "../src/features/connected/session-recovery.ts";
import { isCurrentSocialScope, socialEventDetail, viewerScope } from "../src/features/connected/social-scope.ts";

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
