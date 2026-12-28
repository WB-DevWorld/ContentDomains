import type { Metadata } from "next";
import { headers } from "next/headers";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import { fetchShareAccount, fetchSharePost, postMetadata, previewOrigin, profileMetadata } from "./link-preview";
import { PageFacts } from "./PageFacts";
import { lookAddress, personAddress } from "./readable-path";
import { indexingOn } from "./site-map";
import { siteFacts } from "./structured-data";

/** What the pages anyone can open share when the web server makes them (M-175). PostPage and ProfilePage
    are files of their own, so a list page does not bring their scripts. */
export type Query = Record<string, string | string[] | undefined>;

export const sharedPost = cache((id: string | undefined) => fetchSharePost(id, { apiOrigin: process.env.INTERNAL_API_ORIGIN }));
const sharedAccount = cache((id: string | undefined) => fetchShareAccount(id, { apiOrigin: process.env.INTERNAL_API_ORIGIN }));
export const siteOrigin = cache(async () => previewOrigin(process.env, await headers()));

/** Link previews (M-068): public posts only; anything else gets the generic Matlao preview. A link key is never read here. */
export async function postPageMetadata(id: string | undefined): Promise<Metadata> {
  return postMetadata(await sharedPost(id), await siteOrigin(), indexingOn());
}
export async function profilePageMetadata(id: string | undefined): Promise<Metadata> {
  return profileMetadata(await sharedAccount(id), await siteOrigin(), indexingOn());
}

/**
 * Opening a page, not moving between pages inside the app: that keeps its place without a second request.
 * From the second visit on, the app's own worker (app-sw.js) passes an opened page on. Its request says
 * "empty" too, but still "navigate" (seen in Chromium).
 */
async function openedDirectly() {
  const sent = await headers();
  return sent.get("sec-fetch-dest") !== "empty" || sent.get("sec-fetch-mode") === "navigate";
}
function withQuery(path: string, query: Query) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (name !== "id") for (const one of [value].flat()) if (one !== undefined) params.append(name, one);
  return path + (params.size ? "?" + params.toString() : "");
}

/** /post/?id= sends a public post on to its readable address. A post opened with its private link stays where it is. */
export async function forwardPost(id: string | undefined, query: Query) {
  if (query.key !== undefined || !await openedDirectly()) return;
  const post = await sharedPost(id);
  const path = post && lookAddress(post);
  if (path) permanentRedirect(withQuery(path, query));
}
export async function forwardProfile(id: string | undefined, query: Query) {
  if (!await openedDirectly()) return;
  const account = await sharedAccount(id);
  const path = account && personAddress(account);
  if (path) permanentRedirect(withQuery(path, query));
}

/** Title, description and main address of a list page. Search engines are let in only by the owner's switch. */
export async function listMetadata(path: string, title: Metadata["title"], description: string): Promise<Metadata> {
  const origin = await siteOrigin();
  return { title, description, ...(indexingOn() && origin ? { alternates: { canonical: origin + path } } : {}) };
}
export async function SiteFacts() {
  const origin = await siteOrigin();
  return origin && <PageFacts facts={siteFacts(origin)} />;
}
