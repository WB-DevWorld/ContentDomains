import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CODES_SHOWN, inviteMessage, invitePanelText, joinLink, orderedCodes, nudgeHidden, postInviteMessage, sourceFromUrl, whatsAppUrl, withReferral } from "../src/features/connected/referral.ts";
import { inviteMetadata, inviteToken } from "../src/features/connected/link-preview.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("M-090: tagged landing links are remembered; untagged and unsafe ones are not", () => {
  const params = (href: string) => Object.fromEntries(new URLSearchParams(sourceFromUrl(new URL(href)) ?? ""));
  assert.equal(sourceFromUrl(new URL("https://matlao.com/explore/?q=braids")), null);
  assert.deepEqual(params("https://matlao.com/post/?id=1&ref=ab23cd45"), { ref: "AB23CD45", lp: "/post/" });
  assert.deepEqual(params("https://matlao.com/join/?code=aak96-hggce"), { code: "AAK96HGGCE", lp: "/join/" });
  assert.deepEqual(params("https://matlao.com/?utm_source=WhatsApp&utm_medium=status&utm_campaign=Madina%20pilot"), { us: "whatsapp", um: "status", uc: "madina pilot", lp: "/" });
  assert.equal(sourceFromUrl(new URL("https://matlao.com/post/?code=AAK96HGGCE")), null, "an invite code counts only on the join page");
  assert.equal(sourceFromUrl(new URL("https://matlao.com/?ref=<script>&utm_source=" + "x".repeat(80))), null);
});

test("M-090: shared links carry the member's key once; invite links and messages", () => {
  assert.equal(withReferral("https://matlao.com/post/?id=1", "AB23CD45"), "https://matlao.com/post/?id=1&ref=AB23CD45");
  assert.equal(withReferral("https://matlao.com/post/?id=1&ref=ZZZZZZZZ", "AB23CD45"), "https://matlao.com/post/?id=1&ref=ZZZZZZZZ");
  assert.equal(withReferral("https://matlao.com/post/?id=1", null), "https://matlao.com/post/?id=1");
  assert.equal(joinLink("https://matlao.com", { code: "AAK96HGGCE", ref: "AB23CD45" }), "https://matlao.com/join/?code=AAK96HGGCE");
  assert.equal(joinLink("https://matlao.com", { ref: "AB23CD45" }), "https://matlao.com/join/?ref=AB23CD45");
  const message = inviteMessage("https://matlao.com/join/?code=AAK96HGGCE", true);
  assert.ok(message.endsWith("https://matlao.com/join/?code=AAK96HGGCE"), "the link goes last so WhatsApp shows its preview");
  assert.match(message, /one person/);
  assert.equal(whatsAppUrl("a b&c"), "https://wa.me/?text=a%20b%26c");
  assert.match(postInviteMessage("https://matlao.com/post/?id=1", null), /^I just posted this on Matlao: https:\/\/matlao.com\/post\/\?id=1$/);
  const store = new Map<string, string>([["matlao.invite-hidden.feed", String(2000)]]);
  const storage = { getItem: (key: string) => store.get(key) ?? null };
  assert.equal(nudgeHidden("feed", 1000, storage), true);
  assert.equal(nudgeHidden("feed", 3000, storage), false);
  assert.equal(nudgeHidden("profile", 1000, storage), false);
});

test("M-090: join link previews name the inviter, stay noindex and never invent a name", () => {
  assert.equal(inviteToken("aak96-hggce"), "AAK96HGGCE");
  assert.equal(inviteToken("ab23cd45"), "AB23CD45");
  assert.equal(inviteToken("nope"), null);
  const named = inviteMetadata("Ama Mensah", "https://matlao.com", { code: "AAK96HGGCE" });
  assert.equal((named.openGraph as { title: string }).title, "Ama Mensah invited you to Matlao");
  assert.equal((named.openGraph as { url: string }).url, "https://matlao.com/join/?code=AAK96HGGCE");
  assert.deepEqual(named.robots, { index: false, follow: false });
  const plain = inviteMetadata(null, "https://matlao.com", { ref: "<bad>" });
  assert.equal((plain.openGraph as { title: string }).title, "You're invited to Matlao");
  assert.equal((plain.openGraph as { url: string }).url, "https://matlao.com/join/");
});

test("M-090: invites are on the account page first, in the menu, header, feed, profile and after publishing", () => {
  const account = read("src/features/connected/Account.tsx");
  assert.ok(account.indexOf("<InvitePanel />") < account.indexOf('className="ct-profile-links"'), "the invite panel comes before the account links");
  assert.doesNotMatch(account, /Not used yet<\/span>\s*\{/, "the old run-together row is gone");
  const shell = read("src/features/connected/Shell.tsx");
  assert.match(shell, /<InviteMenuItem \/>/);
  assert.match(shell, /<InviteHeaderButton \/>/);
  assert.match(shell, /rememberSource\(\)/);
  assert.match(read("src/features/connected/Feed.tsx"), /<InviteNudge place="feed" \/>/);
  assert.match(read("src/features/connected/ProfilePortfolio.tsx"), /<InviteNudge place="profile" \/>/);
  assert.match(read("src/features/connected/Post.tsx"), /<JustPublished postId=\{post.id\} \/>/);
  assert.match(read("src/features/connected/Studio.tsx"), /matlao\.just-posted/);
  assert.match(read("src/features/connected/PostActions.tsx"), /withReferral\(/);
  assert.match(read("src/features/connected/admin-sections.ts"), /\/admin\/invites\//);
});

test("M-090: Admin › Invites sets who can join and the monthly allowance", () => {
  const admin = read("src/features/connected/AdminInvites.tsx");
  assert.match(admin, /\/api\/admin\/invite-settings/);
  assert.match(admin, /method: "PUT"/);
  assert.match(admin, /Open to everyone/);
  assert.match(admin, /Invites per member</);
});

test("M-104: the Join page wording and waitlist invites by email in Admin › Invites", () => {
  const join = read("src/features/connected/Join.tsx");
  assert.match(join, /Matlao is invite only for now\./);
  assert.match(join, /Can be as early as a few days or some hours from now\./);
  assert.doesNotMatch(join, /opening by invitation/);
  const admin = read("src/features/connected/AdminInvites.tsx");
  assert.match(admin, /Waitlist invites by email/);
  assert.match(admin, /waitlist \} \}\)/, "the waitlist settings are saved with the rest");
  assert.match(admin, /\/api\/admin\/waitlist/);
  assert.match(admin, /send-now/);
  assert.match(admin, /Email isn’t set up on the server yet/);
});

test("owner, 13 Dec: the invite panel says invite only at the moment and follows the admin's monthly number", () => {
  assert.equal(invitePanelText(true, 3), "Matlao is invite only at the moment, so an invite from you is the way in. Each one lets one friend join. You get 3 new invites every month.");
  assert.match(invitePanelText(true, 1), /You get 1 new invite every month\.$/);
  assert.match(invitePanelText(true, 0), /No new invites are being added this month\.$/);
  assert.match(invitePanelText(false, 3), /^Anyone can join Matlao right now\./);
  assert.doesNotMatch(read("src/features/connected/InviteFriends.tsx"), /opening by invitation/);
});

test("M-106: invites renew each day, week or month, and long code lists start short", () => {
  assert.equal(invitePanelText(true, 2, "week"), "Matlao is invite only at the moment, so an invite from you is the way in. Each one lets one friend join. You get 2 new invites every week.");
  assert.match(invitePanelText(true, 0, "day"), /No new invites are being added today\.$/);
  const codes = [{ code: "A", status: "used" }, { code: "B", status: "available" }, { code: "C", status: "revoked" }, { code: "D", status: "available" }];
  assert.deepEqual(orderedCodes(codes).map(c => c.code), ["B", "D", "A", "C"]);
  assert.equal(CODES_SHOWN, 3);
  const panel = read("src/features/connected/InviteFriends.tsx");
  assert.match(panel, /Show all \$\{data\.codes\.length\} codes/);
  assert.match(read("src/features/connected/AdminInvites.tsx"), /How often<select/);
});

test("owner, 13 Dec: the waitlist range and invite period take days, weeks, months and years", () => {
  assert.match(invitePanelText(true, 5, "year"), /You get 5 new invites every year\.$/);
  const admin = read("src/features/connected/AdminInvites.tsx");
  assert.match(admin, /\{ value: "year", label: "Each year" \}/);
  assert.match(admin, /\{ value: "year", label: "years" \}/);
  assert.match(admin, /minUnit, maxUnit \}/);
});

test("M-212: staff can invite people themselves, test the email, and see why an invite waits", () => {
  const admin = read("src/features/connected/AdminInvites.tsx");
  assert.match(admin, /\/api\/admin\/invite-codes/);
  assert.match(admin, /\/api\/admin\/waitlist\/test-email/);
  assert.match(admin, /The email provider took the test for/, "a message handed over is never called delivered");
  assert.match(admin, /stopped after 5 tries/);
  assert.match(admin, /Waiting: automatic emails are off/);
  assert.equal(admin.match(/"\/api\/admin\/invite-settings"[^)]*viewerScope/g)?.length, 1, "one read, so every section follows a saved change");
});
