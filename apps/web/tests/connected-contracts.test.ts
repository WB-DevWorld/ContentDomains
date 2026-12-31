import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { featuredPath } from "../src/features/connected/page-paths.ts";
import { api, ApiError } from "../src/features/connected/api.ts";
import { parseSession } from "../src/features/connected/contracts.ts";
import { mediaWaitCopy, postPhotoPath, selectedVisualIndex, slideGesture, slideIndex, tileImageUrl, visualCountLabel, visualItemLabel, visualMedia } from "../src/features/connected/media-selection.ts";
import { feedRequest, passwordCheckPath, isUsableUpload, postPath, publicationMessage, safeMediaUrl, safeReturnTo } from "../src/features/connected/mode.ts";
import { orderComments, type Comment } from "../src/features/connected/comment-model.ts";
import { fileKind, uploadFile, validateUploadTarget, type UploadReservation } from "../src/features/connected/upload.ts";

test("connected shell matches the v10 masthead and keeps real sign-in", () => {
  const shell = readFileSync(new URL("../src/features/connected/Shell.tsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/features/connected/v10-shell.css", import.meta.url), "utf8");
  const icon = readFileSync(new URL("../src/components/Icon.tsx", import.meta.url), "utf8");
  const tokens = readFileSync(new URL("../src/features/connected/connected.css", import.meta.url), "utf8");
  const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  const shop = readFileSync(new URL("../src/app/shop/page.tsx", import.meta.url), "utf8");
  assert.match(shell, /v10-shell.css/);
  assert.match(shell, /className="mn-post-link"/);
  assert.match(shell, /signInPath\(destination\)/);
  assert.match(shell, /signupPath\(destination\)/);
  assert.doesNotMatch(shell, /use smaller photos/);
  assert.match(shell, /Continue session/);
  assert.match(shell, /Sign out/);
  assert.match(shell, /\/explore\//);
  assert.match(shell, /\/saved\//);
  assert.match(shell, /import Icon, \{ BrandMark/);
  assert.match(icon, /fill="#5d2748"/);
  assert.match(icon, /stroke="#ffe4c6"/);
  assert.match(layout, /#fbfaf7/);
  assert.doesNotMatch(shell, /#ce1e5b|#bf1a55/);
  assert.doesNotMatch(styles, /#cf1d59|#b5144c|#ffedf3|#b82157/);
  assert.doesNotMatch(tokens, /#bf1a55|#ce1e5b|#fff1f5/);
  assert.doesNotMatch(shell, /AccountChooser|sena\.webp|Choose an account|Switch account|Private preview/);
  assert.match(shop, /import Shop from "@\/features\/connected\/Shop";[\s\S]*return <Shop \/>/);
  assert.doesNotMatch(shop, /isPreview|features\/shop/);
});

test("connected API mutations fail before transport when no CSRF token is available", async () => {
  const previous = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({}); };
  try {
    await assert.rejects(api("/api/posts", { method: "POST", body: {} }), (error: unknown) => error instanceof ApiError && error.status === 401);
    assert.equal(called, false);
  } finally { globalThis.fetch = previous; }
});

test("connected requests keep cookies on the app origin, bypass caches and transmit server CSRF", async () => {
  const previous = globalThis.fetch;
  const calls: { input: string; options: RequestInit }[] = [];
  globalThis.fetch = async (input, options) => { calls.push({ input: String(input), options: options! }); return Response.json({ post: { id: "saved", status: "processing" } }); };
  try {
    const response = await api<{ post: { status: string } }>("/api/posts", { method: "POST", csrfToken: "server-csrf", body: { clientRequestId: "same-on-retry", rightsConfirmed: true } });
    assert.equal(response.post.status, "processing");
    assert.equal(calls[0].options.credentials, "same-origin");
    assert.equal(calls[0].options.cache, "no-store");
    assert.equal(calls[0].options.redirect, "error");
    assert.equal((calls[0].options.headers as Record<string, string>)["X-CSRF-Token"], "server-csrf");
    assert.deepEqual(JSON.parse(calls[0].options.body as string), { clientRequestId: "same-on-retry", rightsConfirmed: true });
    await assert.rejects(api("https://other.example/api/posts"), ApiError);
    assert.equal(calls.length, 1);
  } finally { globalThis.fetch = previous; }
});

test("error responses preserve consent codes without accepting login HTML or leaking server failures", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ message: "Confirm public reuse.", error: "public_narration_reuse_confirmation_required" }, { status: 409 });
    await assert.rejects(api("/api/posts"), (error: unknown) => error instanceof ApiError && error.code === "public_narration_reuse_confirmation_required" && error.message === "Confirm public reuse.");
    globalThis.fetch = async () => new Response("<html>Sign in</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    await assert.rejects(api("/api/posts"), (error: unknown) => error instanceof ApiError && error.message.includes("unexpected response"));
    globalThis.fetch = async () => Response.json({ message: "internal database configuration detail" }, { status: 500 });
    await assert.rejects(api("/api/posts"), (error: unknown) => error instanceof ApiError && !error.message.includes("database"));
    globalThis.fetch = async () => { throw new TypeError("Network failure"); };
    await assert.rejects(api("/api/posts"), (error: unknown) => error instanceof ApiError && error.status === 0);
  } finally { globalThis.fetch = previous; }
});

test("authenticated UI requires an authoritative session and explicit capabilities", () => {
  const session = { account: { id: "a", displayName: "Member", kind: "personal", plan: "Free" }, user: { id: "u", displayName: "Member" }, csrfToken: "csrf", capabilities: { publishing: true, media: true, enquiries: true, commerce: false, promotions: false, organizationManagement: false } };
  assert.equal(parseSession(session).account.id, "a");
  assert.throws(() => parseSession({ ...session, csrfToken: "" }));
  assert.throws(() => parseSession({ ...session, capabilities: undefined }));
  assert.throws(() => parseSession({ ...session, account: { ...session.account, plan: "invented" } }));
});

test("pending files and pending posts are never presented as ready or published", () => {
  assert.equal(isUsableUpload("pending"), false);
  assert.equal(isUsableUpload("failed"), false);
  assert.equal(isUsableUpload("uploaded"), true);
  assert.equal(isUsableUpload("processing"), true);
  assert.equal(isUsableUpload("ready"), true);
  assert.match(publicationMessage("processing"), /before publication/);
  assert.match(publicationMessage("needs_review"), /waiting for review/);
  assert.doesNotMatch(publicationMessage("failed"), /is live/);
  assert.match(publicationMessage("published"), /is live/);
  assert.equal(postPath("id/with?characters"), "/post/?id=id%2Fwith%3Fcharacters");
  const items = [{ kind: "audio" }, { kind: "image" }, { kind: "video" }];
  assert.deepEqual(visualMedia(items).map(item => item.kind), ["image", "video"]);
  assert.equal(selectedVisualIndex("photo=2", 2), 1);
  assert.equal(selectedVisualIndex("angle=2", 2), 1);
  assert.equal(selectedVisualIndex("photo=2&angle=1", 2), 0);
  assert.equal(selectedVisualIndex("photo=2&photo=3", 2), 0);
  assert.equal(selectedVisualIndex("photo=9", 2), 0);
  assert.equal(postPhotoPath("post", 0), "/post/?id=post");
  assert.equal(postPhotoPath("post", 1), "/post/?id=post&photo=2");
  assert.equal(visualItemLabel("image", 0), "Photo 1");
  assert.equal(visualItemLabel("video", 2), "Video 3");
  assert.equal(slideGesture(10, 0), 0);
  assert.equal(slideGesture(-80, 10), 1);
  assert.equal(slideGesture(80, 10), -1);
  assert.equal(slideIndex(0, -1, 3), 2);
  assert.equal(feedRequest({ mode: "discover", domainId: "hair" }), "/api/posts?mode=discover&domainId=hair");
  assert.match(feedRequest({ mode: "following", authorId: "person" }), /mode=following/);
  assert.match(feedRequest({ mode: "surprise", seed: 11 }), /seed=11/);
  assert.equal(visualCountLabel([{ kind: "image" }, { kind: "video" }]), "2 photos and clips");
  assert.equal(visualCountLabel([{ kind: "image" }]), "");
  assert.equal(mediaWaitCopy("failed"), "This file is unavailable.");
  assert.equal(mediaWaitCopy("ready"), "This file is unavailable.");
  assert.equal(mediaWaitCopy("processing"), "This file is being prepared.");
  const post = readFileSync(new URL("../src/features/connected/Post.tsx", import.meta.url), "utf8");
  const renderer = readFileSync(new URL("../src/features/connected/PostMedia.tsx", import.meta.url), "utf8");
  const feed = readFileSync(new URL("../src/features/connected/Feed.tsx", import.meta.url), "utf8");
  // v10 post detail: media and narration lead, Comments and Services share a tabbed panel.
  const page = post.slice(post.indexOf("export default function ConnectedPost"));
  assert.ok(page.indexOf("<PostMedia") < page.indexOf("<PublicNarration"));
  assert.ok(page.indexOf("<PublicNarration") < page.indexOf("<PostArticle"));
  assert.ok(page.indexOf("<ReportPost") < page.indexOf("<PostPanel"));
  assert.match(post, /role="tablist"/);
  assert.match(post, /id="ld-pane-comments"[^]*<Discussion/);
  assert.match(post, /id="ld-pane-services"[^]*<PostOfferings/);
  assert.match(post, /<RelatedPosts postId=/);
  assert.match(post, /This post is unavailable/);
  // Feed comments open in place in the card, never in a popup (13 Dec 2026).
  assert.match(feed, /className="ma-comment-compose ct-feed-compose"/);
  assert.doesNotMatch(feed, /aria-labelledby=\{"join-"/);
  const actions = readFileSync(new URL("../src/features/connected/PostActions.tsx", import.meta.url), "utf8");
  const discussion = readFileSync(new URL("../src/features/connected/Discussion.tsx", import.meta.url), "utf8");
  assert.match(actions, /unconfirmedSocialWrite/);
  assert.match(actions, /confirmPost\(/);
  assert.match(actions, /socialReadDecision\(/);
  assert.match(actions, /post\.commentCount \?\? 0/);
  assert.match(feed, /feedPosts\(/); // dedupeById inside feed-page.ts
  assert.match(discussion, /await api\([\s\S]*matlao:comment[\s\S]*resource\.reload\(\)/);
  assert.match(post, /detail\.postId === id[\s\S]*result\.reload\(\)/);
  assert.match(renderer, /visualItemLabel/);
  assert.match(feed, /PublicNarration/);
  assert.doesNotMatch(renderer + feed, /AI concept|sena\.webp|framesFor|front angle|back angle/);
});

test("studio submission explains automatic or reviewed articles and keeps the owned upload path", () => {
  const studio = readFileSync(new URL("../src/features/connected/Studio.tsx", import.meta.url), "utf8");
  const library = readFileSync(new URL("../src/features/connected/Library.tsx", import.meta.url), "utf8");
  const upload = readFileSync(new URL("../src/features/connected/upload.ts", import.meta.url), "utf8");
  // M-023: posts go live before their article, which follows in the background.
  assert.match(studio, /Your post goes live as soon as its media checks pass\./);
  assert.doesNotMatch(studio, /appear publicly after its media and narration checks/);
  assert.match(studio, /<UploadPanel/);
  assert.match(studio, /Choose a new audio recording/);
  // Narrations are single-use (M-015): used recordings are never offered again.
  assert.match(studio, /item\.kind === "audio" && !item\.usedAsNarration/);
  assert.doesNotMatch(studio, /allowPublicNarrationReuse/);
  assert.match(studio, /Open your library/);
  assert.match(studio, /rightsConfirmed: true/);
  assert.match(library, /uploadFile\(/);
  assert.match(upload, /export async function uploadFile/);
  assert.match(publicationMessage("processing"), /being checked before publication/);
  assert.match(publicationMessage("needs_review"), /waiting for review/);
  assert.doesNotMatch(publicationMessage("needs_review"), /is live/);
});

test("media and return destinations reject executable or external authority changes", () => {
  for (const input of ["https://evil.example/", "//evil.example/", "/\\evil.example/", "/\nLocation:evil", "/api/auth/login"]) assert.equal(safeReturnTo(input), "/");
  assert.equal(safeReturnTo("/post/?id=123"), "/post/?id=123");
  assert.equal(safeMediaUrl("javascript:alert(1)"), undefined);
  assert.equal(safeMediaUrl("data:text/html,bad"), undefined);
  assert.equal(safeMediaUrl("//untrusted.example/file"), undefined);
  assert.equal(safeMediaUrl("/api/media/123/content"), "/api/media/123/content");
  assert.throws(() => validateUploadTarget("http://untrusted.example/upload"));
  assert.throws(() => validateUploadTarget("https://user:password@example.org/upload"));
  assert.equal(validateUploadTarget("http://127.0.0.1:9000/upload"), "http://127.0.0.1:9000/upload");
  assert.equal(fileKind({ type: "image/svg+xml" }), undefined);
});

test("comment threads stay together, cap visual depth, and tolerate paginated parents and cycles", () => {
  const comment = (id: string, parentId: string | null, depth: number): Comment => ({ id, parentId, depth, status: "visible", message: id, author: { id: "a", displayName: "Member" }, replyTo: null, createdAt: "2026-12-09T10:00:00.000Z" });
  const result = orderComments([comment("a", null, 1), comment("b", null, 1), comment("a1", "a", 2), comment("a2", "a1", 3), comment("orphan", "not-loaded", 3), comment("cycle1", "cycle2", 9), comment("cycle2", "cycle1", 9)]);
  assert.deepEqual(result.slice(0, 4).map(item => item.id), ["a", "a1", "a2", "b"]);
  assert.equal(result.length, 7);
  assert.ok(result.every(item => item.depth <= 3));
});

test("a lost upload completion response retries the same reservation without reuploading bytes", async () => {
  const originalFetch = globalThis.fetch;
  const originalXHR = globalThis.XMLHttpRequest;
  let begins = 0, puts = 0, completions = 0, recoveryChecks = 0;
  const sentHeaders: string[] = [];
  class MockRequest {
    status = 200; withCredentials = false; upload = {}; onload: (() => void) | null = null;
    open() {} setRequestHeader(key: string) { sentHeaders.push(key.toLowerCase()); } abort() {}
    send() { puts++; assert.equal(this.withCredentials, false); queueMicrotask(() => this.onload?.()); }
  }
  globalThis.XMLHttpRequest = MockRequest as unknown as typeof XMLHttpRequest;
  globalThis.fetch = async input => {
    if (String(input).endsWith("/uploads")) { begins++; return Response.json({ id: "asset-one", uploadUrl: "https://storage.example/upload", headers: { "Content-Type": "image/jpeg", "Content-Length": "3" } }); }
    if (String(input).endsWith("/resume")) { recoveryChecks++; return Response.json({ action: "received", media: { id: "asset-one", kind: "image", status: "uploaded" } }); }
    completions++;
    if (completions === 1) throw new TypeError("Connection lost after the server accepted the file");
    return Response.json({ media: { id: "asset-one", kind: "image", status: "uploaded" } });
  };
  const resume: { current: UploadReservation | null } = { current: null };
  const file = new File([new Uint8Array([1, 2, 3])], "photo.jpg", { type: "image/jpeg" });
  try {
    await assert.rejects(uploadFile(file, "csrf", () => {}, new AbortController().signal, resume), ApiError);
    const result = await uploadFile(file, "csrf", () => {}, new AbortController().signal, resume);
    assert.equal(result.id, "asset-one");
    assert.equal(begins, 1); assert.equal(puts, 1); assert.equal(completions, 1); assert.equal(recoveryChecks, 1);
    assert.deepEqual(sentHeaders, ["content-type"]);
    assert.equal(resume.current, null);
  } finally { globalThis.fetch = originalFetch; globalThis.XMLHttpRequest = originalXHR; }
});

test("explore uses the discovery grid instead of the feed card", () => {
  const explore = readFileSync(new URL("../src/features/connected/ExploreGrid.tsx", import.meta.url), "utf8");
  const destinations = readFileSync(new URL("../src/features/connected/Destinations.tsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/features/connected/v10-explore.css", import.meta.url), "utf8");
  assert.match(explore, /className="ct-ex-grid"/);
  assert.match(explore, /postPath\(post\)/);
  assert.match(explore, /profilePath\(post\.author\)/);
  assert.match(explore, /collectionPath\(post\.collection\.id\)/);
  assert.match(explore, /signInPath\(returnTo\)|PostSaveButton/);
  assert.match(explore, /width=\{width\}/);
  assert.match(explore, /height=\{height\}/);
  assert.match(explore, /Processing/);
  assert.match(explore, /This photo is unavailable/);
  assert.match(explore, /No published posts yet/);
  assert.match(explore, /Show more/);
  assert.doesNotMatch(explore, /ConnectedPostCard/);
  assert.doesNotMatch(destinations, /ct-explore-posts/);
  assert.match(styles, /aspect-ratio: 4 \/ 5/);
  assert.match(styles, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test("the public profile leads with collections and does not invent a handle", () => {
  const profile = readFileSync(new URL("../src/features/connected/ProfilePortfolio.tsx", import.meta.url), "utf8");
  const destinations = readFileSync(new URL("../src/features/connected/Destinations.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../src/app/me/page.tsx", import.meta.url), "utf8");
  assert.match(profile, /className="ct-albums"/);
  assert.match(profile, /profile\.account\.handle/);
  assert.match(profile, /profile\.account\.portraitUrl/);
  assert.match(profile, /Account settings/);
  assert.match(profile, /This profile is unavailable/);
  assert.match(profile, /Choose a collection when you add your first post/);
  assert.match(profile, /Published by /);
  assert.doesNotMatch(profile, /Credit ·/);
  assert.match(destinations, /This collection is unavailable/);
  assert.match(destinations, /CollectionPostGrid/);
  assert.match(page, /ConnectedOwnerPortfolio/);
  assert.doesNotMatch(page, /ConnectedAccount/);
});

test('every narration player offers no download and the library can delete unused recordings', () => {
  const dir = new URL("../src/features/connected/", import.meta.url);
  for (const name of ["Library.tsx", "Post.tsx", "NarrationPlayer.tsx", "ReviewQueue.tsx"]) {
    const source = readFileSync(new URL(name, dir), "utf8");
    const players = source.match(/<audio\b[^>]*?(?:\/>|>)/gs) ?? [];
    assert.ok(players.length, name + " has an audio player");
    for (const player of players) assert.match(player, /narrationPlaybackProps/, name);
  }
  const guard = readFileSync(new URL("audio-guard.ts", dir), "utf8");
  assert.match(guard, /controlsList: "nodownload/);
  const removal = readFileSync(new URL("media-removal.tsx", dir), "utf8");
  assert.match(removal, /Delete that post first/);
  assert.match(removal, /method: "DELETE"/);
});

test("AI-assisted articles are labelled, creators can edit them, and only admins see article costs", () => {
  const post = readFileSync(new URL("../src/features/connected/Post.tsx", import.meta.url), "utf8");
  const settings = readFileSync(new URL("../src/features/connected/ArticleSettings.tsx", import.meta.url), "utf8");
  assert.match(post, /"AI-assisted article"/);
  assert.match(post, /edited by the creator/);
  assert.match(post, /"\/article", \{ method: "PATCH"/);
  assert.match(post, /owner && post\.status === "published"/);
  assert.match(settings, /capabilities\.platformSettings === true/);
  assert.match(settings, /method: "PUT"/);
  assert.match(settings, /per article/);
  assert.doesNotMatch(settings, /API_KEY: /);
});

test("staff moderate posts and offerings with a listed reason, loaded only when opened", () => {
  const panel = readFileSync(new URL("../src/features/connected/Moderation.tsx", import.meta.url), "utf8");
  const post = readFileSync(new URL("../src/features/connected/Post.tsx", import.meta.url), "utf8");
  const offerings = readFileSync(new URL("../src/features/connected/Offerings.tsx", import.meta.url), "utf8");
  assert.match(panel, /capabilities\.editorialReview === true/);
  assert.match(panel, /staff && open \?/);
  assert.match(panel, /Choose a reason/);
  assert.match(post, /<ModerationPanel kind="post"/);
  assert.match(offerings, /<ModerationPanel kind="offering"/);
});

test("staff keywords stay in a staff-only panel that locks once the creator approves", () => {
  const panel = readFileSync(new URL("../src/features/connected/StaffArticle.tsx", import.meta.url), "utf8");
  const post = readFileSync(new URL("../src/features/connected/Post.tsx", import.meta.url), "utf8");
  assert.match(panel, /capabilities\.editorialReview === true/);
  assert.match(panel, /staff && open \?/);
  assert.match(panel, /disabled=\{busy \|\| !canEdit/);
  assert.match(panel, /view\?\.post\.canEdit === true/);
  assert.match(panel, /\/regenerate/);
  assert.match(post, /\{staff && !owner && <StaffArticlePanel/);
  assert.match(post, /\/article\/approve/);
});

test("a password check asks AccessLobby again and returns only to a safe Matlao path (M-045)", () => {
  assert.equal(passwordCheckPath("/library/?tab=photos"), "/api/auth/login?reauth=1&returnTo=%2Flibrary%2F%3Ftab%3Dphotos");
  assert.equal(passwordCheckPath("https://evil.test/"), "/api/auth/login?reauth=1&returnTo=%2F");
});

test("the library filters on the server by type, use, name and order", () => {
  const library = readFileSync(new URL("../src/features/connected/Library.tsx", import.meta.url), "utf8");
  assert.match(library, /"\/api\/media" \+ \(query \? "\?" \+ query : ""\)/);
  for (const key of ["kind", "use", "sort", "q"]) assert.match(library, new RegExp(`params\\.set\\("${key}"`));
  assert.match(library, /Not used yet/);
  assert.match(library, /No files match/);
});

test("privacy controls share with a list of people and ask before changing what is inside", () => {
  const privacy = readFileSync(new URL("../src/features/connected/CollectionPrivacy.tsx", import.meta.url), "utf8");
  assert.match(privacy, /\/api\/people\/share-search\?q=/);
  assert.match(privacy, /sharedWithAccountIds/);
  assert.match(privacy, /privacy-impact/);
  assert.match(privacy, /Apply to everything inside/);
  assert.match(privacy, /Let each keep its own setting/);
  assert.match(privacy, /of 100 people/);
  assert.doesNotMatch(privacy, /Paste the profile link/);
});

test("studio publishes in four steps and reviews before submitting", () => {
  const studio = readFileSync(new URL("../src/features/connected/Studio.tsx", import.meta.url), "utf8");
  assert.match(studio, /const STEPS = \["Media", "Narration", "Details", "Review"\]/);
  assert.match(studio, /aria-label="Publishing steps"/);
  assert.match(studio, /aria-current=\{index === step \? "step" : undefined\}/);
  for (const index of [0, 1, 2, 3]) assert.match(studio, new RegExp(`hidden=\\{step !== ${index}\\}`));
  assert.match(studio, /Review your post/);
  assert.match(studio, /if \(step !== 3\) \{ go\(/);
  assert.ok(studio.indexOf("I have permission to share") < studio.indexOf("Review your post"));
});

test("saved uses the v10 tile grid with server search, a full count and private wording", () => {
  const saved = readFileSync(new URL("../src/features/connected/Saved.tsx", import.meta.url), "utf8");
  assert.match(saved, /className="ct-ex-grid"/);
  assert.match(saved, /ExploreTile/);
  assert.doesNotMatch(saved, /ConnectedPostCard/);
  assert.match(saved, /"\/api\/saved" \+ \(q \? "\?q=" \+ encodeURIComponent\(q\)/);
  assert.match(saved, /saved\.data\?\.total/);
  assert.match(saved, /Only you can see what you save/);
  assert.match(saved, /No saved posts match/);
  assert.match(saved, /Discover posts/);
  assert.doesNotMatch(saved, /on this device/);
});

test("featured members is a Max and Ultra benefit that counts real views and hides when empty", () => {
  const rail = readFileSync(new URL("../src/features/connected/Featured.tsx", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../src/features/connected/FeaturedAdmin.tsx", import.meta.url), "utf8");
  const feed = readFileSync(new URL("../src/features/connected/Feed.tsx", import.meta.url), "utf8");
  const post = readFileSync(new URL("../src/features/connected/Post.tsx", import.meta.url), "utf8");
  assert.match(rail, /<h2 id="featured-members-title">Featured members<\/h2>/);
  assert.doesNotMatch(rail, /A Max and Ultra benefit · 24-hour rotation/, "the owner removed this line (13 Dec)");
  assert.match(rail, /if \(!items\.length\) return null/);
  assert.match(rail, /entry\.intersectionRatio >= 0\.5/);
  assert.match(rail, /viewer === item\.member\.id/);
  assert.match(rail, /Extend your featured window until/);
  assert.match(rail, /Quiet areas can show none/);
  assert.match(feed, /mode === "discover" && !selected && <FeaturedMembers area=\{place\?\.name\} \/>/);
  const explore = readFileSync(new URL("../src/features/connected/ExploreGrid.tsx", import.meta.url), "utf8");
  assert.match(explore, /\{!q && <FeaturedMembers area=\{area\} \/>\}/);
  assert.equal(featuredPath("gh", "  Osu "), "/api/featured?country=GH&area=Osu");
  assert.equal(featuredPath("ghana", "x".repeat(200)), "/api/featured?area=" + "x".repeat(120));
  assert.match(post, /owner && post\.status === "published" && <FeaturePost postId=\{post\.id\} \/>/);
  assert.match(admin, /\/api\/admin\/featured\/settings/);
  assert.match(admin, /session\?\.capabilities\.platformSettings && list\.data && <SettingsForm/);
});

test("narration waveform bars are scaled to fit the player", () => {
  const player = readFileSync(new URL("../src/features/connected/NarrationPlayer.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/features/connected/connected.css", import.meta.url), "utf8");
  assert.match(player, /style=\{\{ height: waveformBarPx\(height\) \}\}/);
  assert.match(player, /Math\.round\(3 \+ value \* 0\.17\)/);
  assert.match(css, /\.mv-wave \{ height: 20px; overflow: hidden; \}/);
});

test("photo tiles use the small rendition whenever the server made one", () => {
  assert.equal(tileImageUrl({ url: "/api/media/a/content", smallUrl: "/api/media/a/content?size=small" }), "/api/media/a/content?size=small");
  assert.equal(tileImageUrl({ url: "/api/media/a/content" }), "/api/media/a/content");
  assert.equal(tileImageUrl(undefined), undefined);
  const sources = ["ExploreGrid.tsx", "Feed.tsx", "Post.tsx"].map(name => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8"));
  for (const source of sources) assert.match(source, /tileImageUrl\(/);
  assert.doesNotMatch(sources[0], /<img src=\{readyImage\.url\}/);
});

test("members report someone else's comment or profile and staff can close it (launch checklist 2.3)", () => {
  const discussion = readFileSync(new URL("../src/features/connected/Discussion.tsx", import.meta.url), "utf8");
  const profile = readFileSync(new URL("../src/features/connected/ProfilePortfolio.tsx", import.meta.url), "utf8");
  const queue = readFileSync(new URL("../src/features/connected/ModerationQueue.tsx", import.meta.url), "utf8");
  assert.match(discussion, /comment\.author\.id !== session\.account\.id && <ReportMember kind="comment"/);
  assert.match(discussion, /"\/api\/comments\/"/);
  assert.match(discussion, /"\/api\/accounts\/"/);
  // Staging audit, 13 Dec: profile Report, Block and Moderate sit in v10's ••• menu.
  assert.match(profile, /\{!own && <ProfileMenu id=\{profile\.account\.id\}/);
  assert.match(profile, /<ReportMember startOpen kind="profile"/);
  assert.match(queue, /\/api\/admin\/moderation\/\$\{kind\}\//);
});
