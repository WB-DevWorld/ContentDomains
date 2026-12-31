import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lookAddress, personAddress } from "../src/features/connected/readable-path.ts";
import {
  APP_ICON, GENERIC_DESCRIPTION, captionParts, fetchShareAccount, fetchSharePost, firstParam, genericMetadata, plainText,
  postMetadata, previewOrigin, profileMetadata, truncateText, type SharePost,
} from "../src/features/connected/link-preview.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const origin = "https://staging.matlao.com";
const postId = "3f1c2b9e-8d4a-4c7b-9e2f-1a2b3c4d5e6f";
const accountId = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const imageId = "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
const publicPost: SharePost = {
  id: postId,
  caption: "Knotless braids for the weekend\nTook four hours with my sister in Osu, and the ends were sealed with hot water so they last.",
  author: { id: accountId, displayName: "Ama Mensah" },
  image: { url: `/api/media/${imageId}/content?size=small`, width: 720, height: 960 },
};
const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name.toLowerCase()] ?? null });
const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("a public post gets its heading, a short plain description, a canonical address and its photo", () => {
  const metadata = postMetadata(publicPost, origin);
  const og = metadata.openGraph as Record<string, any>;
  assert.equal(metadata.title, "Knotless braids for the weekend");
  assert.equal(og.title, "Knotless braids for the weekend");
  assert.equal(og.url, origin + lookAddress(publicPost));
  assert.ok(Array.from(og.description as string).length <= 80);
  assert.match(og.description, /^Took four hours with my sister in Osu/);
  assert.ok((og.description as string).endsWith("\u2026"));
  assert.deepEqual(og.images, [{ url: `${origin}/api/media/${imageId}/content?size=small`, width: 720, height: 960, alt: "Knotless braids for the weekend" }]);
  assert.equal((metadata.twitter as any).card, "summary_large_image");
  assert.deepEqual((metadata.twitter as any).images, [`${origin}/api/media/${imageId}/content?size=small`]);
  assert.deepEqual(metadata.robots, { index: false, follow: false });
});

test("a post without a caption or a usable photo still has a title and the absolute app icon", () => {
  const metadata = postMetadata({ ...publicPost, caption: "", image: null }, origin);
  const og = metadata.openGraph as Record<string, any>;
  assert.equal(og.title, "Ama Mensah on Matlao");
  assert.equal(og.description, "A post by Ama Mensah on Matlao.");
  assert.deepEqual(og.images, [{ url: origin + APP_ICON.path, width: 512, height: 512, type: "image/png", alt: "Matlao" }]);
  assert.equal((metadata.twitter as any).card, "summary");
});

test("a missing post (private, link-only, failing) gets the generic preview with no post address or key", () => {
  const metadata = postMetadata(null, origin);
  const og = metadata.openGraph as Record<string, any>;
  assert.equal(metadata.title, "Community post");
  assert.equal(og.title, "Matlao");
  assert.equal(og.description, GENERIC_DESCRIPTION);
  assert.equal(og.url, origin + "/");
  assert.deepEqual(og.images, [{ url: origin + "/icons/icon-512.png?v=2", width: 512, height: 512, type: "image/png", alt: "Matlao" }]);
  assert.deepEqual(metadata.robots, { index: false, follow: false });
  assert.deepEqual(genericMetadata(origin, "Profile").openGraph, og);
});

test("profiles use the name, the start of the bio, the profile address and their picture", () => {
  const account = { id: accountId, displayName: "Ama Mensah", handle: "ama", bio: "Braider in Osu.\nBookings open on weekends for knotless, cornrows and twists, with home visits too.", image: null };
  const metadata = profileMetadata(account, origin);
  const og = metadata.openGraph as Record<string, any>;
  assert.equal(og.title, "Ama Mensah on Matlao");
  assert.equal(metadata.title, "Ama Mensah", "the layout template adds \" | Matlao\"");
  assert.equal(og.url, origin + personAddress(account));
  assert.ok(!og.description.includes("\n"));
  assert.ok(Array.from(og.description as string).length <= 80);
  assert.equal(og.images[0].url, origin + "/icons/icon-512.png?v=2");
  assert.equal(profileMetadata({ ...account, bio: "" }, origin).description, "See Ama Mensah's posts on Matlao.");
  assert.equal(profileMetadata(null, origin).title, "Profile");
  assert.equal((profileMetadata(null, origin).openGraph as any).title, "Matlao");
});

test("text is plain and truncated at a word", () => {
  assert.equal(plainText(" a\u0000b\n\tc\u202e d "), "a b c d");
  assert.equal(truncateText("short"), "short");
  const long = "word ".repeat(40);
  const cut = truncateText(long, 80);
  assert.ok(Array.from(cut).length <= 80);
  assert.ok(cut.endsWith("word\u2026"));
  // A single unbroken run is cut by characters, emoji kept whole.
  const emoji = truncateText("💇🏾".repeat(60), 20);
  assert.ok(Array.from(emoji).length <= 20);
  assert.ok(!emoji.includes("\ufffd"));
  const longHeading = captionParts("x ".repeat(80));
  assert.ok(Array.from(longHeading.heading).length <= 100);
  assert.equal(captionParts("Title\nline two\nline three").rest, "line two line three");
});

test("the site address comes from APP_ORIGIN or the request host, never from a malformed host", () => {
  assert.equal(previewOrigin({ APP_ORIGIN: "https://matlao.com/" }, headers({ host: "evil.example" })), "https://matlao.com");
  assert.equal(previewOrigin({}, headers({ host: "staging.matlao.com" })), "https://staging.matlao.com");
  assert.equal(previewOrigin({}, headers({ "x-forwarded-host": "staging.matlao.com", "x-forwarded-proto": "https", host: "web:3000" })), "https://staging.matlao.com");
  assert.equal(previewOrigin({}, headers({ host: "localhost:3000" })), "http://localhost:3000");
  assert.equal(previewOrigin({}, headers({ host: "bad host/<script>" })), null);
  assert.equal(previewOrigin({ APP_ORIGIN: "not a url" }, headers({})), null);
  // Without an address nothing relative is written as og:url or og:image.
  const og = postMetadata(publicPost, null).openGraph as Record<string, any>;
  assert.equal(og.url, undefined);
  assert.equal(og.images, undefined);
});

test("the share read sends no cookies or key, and any failure gives null", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const ok = await fetchSharePost(postId.toUpperCase(), { apiOrigin: "http://matlao-api:3001", fetcher: async (url, init) => { seen = { url, init }; return json(200, { post: publicPost })(); } });
  // An API that does not say whether it is in the site map keeps it out of search.
  assert.deepEqual(ok, { ...publicPost, title: null, place: null, listed: false });
  assert.equal(seen?.url, `http://matlao-api:3001/api/share/posts/${postId}`);
  assert.equal(seen?.init.credentials, "omit");
  assert.equal(new Headers(seen?.init.headers).get("cookie"), null);
  assert.ok(seen?.init.signal instanceof AbortSignal);

  const deps = (fetcher: any) => ({ apiOrigin: "http://matlao-api:3001", fetcher });
  assert.equal(await fetchSharePost(postId, deps(json(404, { error: "not_found" }))), null);
  assert.equal(await fetchSharePost(postId, deps(json(500, {}))), null);
  assert.equal(await fetchSharePost(postId, deps(async () => { throw new TypeError("fetch failed"); })), null);
  assert.equal(await fetchSharePost(postId, deps(async () => new Response("<html>", { status: 200 }))), null);
  assert.equal(await fetchSharePost(postId, deps(json(200, { post: { ...publicPost, id: accountId } }))), null);
  // A slow API is abandoned after the timeout (AbortSignal.timeout does not hold the event loop open).
  const keepAlive = setTimeout(() => {}, 1000);
  const slow = await fetchSharePost(postId, { apiOrigin: "http://matlao-api:3001", timeoutMs: 20, fetcher: (_url, init) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))) });
  clearTimeout(keepAlive);
  assert.equal(slow, null);
  // Not an identifier: never asked.
  let asked = false;
  assert.equal(await fetchSharePost("../admin", deps(async () => { asked = true; return json(200, { post: publicPost })(); })), null);
  assert.equal(await fetchSharePost(undefined, deps(async () => { asked = true; return json(200, {})(); })), null);
  assert.equal(asked, false);
  // An image the API did not shape as a small public rendition is dropped.
  const odd = await fetchSharePost(postId, deps(json(200, { post: { ...publicPost, image: { url: "https://elsewhere.example/x.jpg", width: 720, height: 720 } } })));
  assert.equal(odd?.image, null);

  const account = await fetchShareAccount(accountId, deps(json(200, { account: { id: accountId, displayName: "Ama", handle: null, bio: "Hi", image: null } })));
  assert.deepEqual(account, { id: accountId, displayName: "Ama", handle: null, bio: "Hi", image: null, listed: false });
  assert.equal(await fetchShareAccount(accountId, deps(json(404, {}))), null);
  assert.equal(firstParam(["a", "b"]), "a");
});

test("the post and profile pages build server metadata from the share reads and never read the link key", () => {
  for (const page of ["src/app/post/page.tsx", "src/app/profile/page.tsx"]) {
    const source = read(page);
    assert.match(source, /export async function generateMetadata/);
    assert.match(source, /PageMetadata\(firstParam\(\(await searchParams\)\.id\)\)/);
    assert.doesNotMatch(source, /cookies\(/);
  }
  // A private link's key only says "leave this one to the browser" (M-175); its value goes nowhere.
  assert.match(read("src/app/post/page.tsx"), /privateLink=\{query\.key !== undefined\}/);
  assert.equal(read("src/app/post/page.tsx").match(/\.key/g)?.length, 1);
  assert.match(read("src/features/connected/public-pages.tsx"), /if \(query\.key !== undefined \|\| /);
  assert.match(read("src/features/connected/PostPage.tsx"), /&& !privateLink \? await firstParts\(postPagePath\(id\)\) : \[\]/);
  assert.match(read("next.config.ts"), /output: "standalone"/);
});

test("the JPEG link-preview copy (M-085) is accepted as a preview image, other sizes are not", async () => {
  const withImage = (url: string) => fetchSharePost(postId, { apiOrigin: "http://matlao-api:3001", fetcher: json(200, { post: { ...publicPost, image: { url, width: 720, height: 960 } } }) });
  assert.equal((await withImage(`/api/media/${imageId}/content?size=share`))?.image?.url, `/api/media/${imageId}/content?size=share`);
  assert.equal((await withImage(`/api/media/${imageId}/content?size=full`))?.image, null);
});
