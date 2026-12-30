import { cache } from "react";
import { cookies, headers } from "next/headers";
import type { FirstParts } from "./first-data";
import { readPublic } from "./link-preview";

/**
 * Reads the web server makes for a page's first answers (M-175). They carry no cookie, so they
 * hold only what a signed-out visitor may see. Someone with a sign-in gets no parts at all: their
 * browser asks for itself, with their own blocks, follows and saves.
 */
export const SESSION_COOKIES = ["__Host-matlao_session", "matlao_session"];
/** A larger answer stays out of the page; the browser then asks for it as before. */
export const PART_LIMIT = 200_000;
/** What the API already receives from every browser through Cloudflare: country and visitor counting need them. */
const VISITOR_HEADERS = ["cf-connecting-ip", "cf-ipcountry", "user-agent"];

export const signedIn = cache(async () => {
  const jar = await cookies();
  return SESSION_COOKIES.some(name => jar.has(name));
});

export const visitorHeaders = cache(async (): Promise<Record<string, string>> => {
  const sent = await headers();
  return Object.fromEntries(VISITOR_HEADERS.flatMap(name => sent.get(name) ? [[name, sent.get(name)!]] : []));
});

const read = cache(async (path: string) => {
  return readPublic(path, { apiOrigin: process.env.INTERNAL_API_ORIGIN, headers: await visitorHeaders(), limit: PART_LIMIT });
});

/** The answers for these addresses, side by side. One that fails is left out and the browser asks for it. */
export async function firstParts(...paths: string[]): Promise<FirstParts> {
  if (await signedIn()) return [];
  const answers = await Promise.all(paths.map(path => read(path)));
  return paths.flatMap((path, index): FirstParts => answers[index] ? [[path, answers[index]]] : []);
}
