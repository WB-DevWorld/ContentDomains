/**
 * Readable addresses for public posts and profiles (M-175):
 * /looks/<words>-<code>/ and /people/<words>-<code>/. The code is the item's id written shorter
 * (25 characters, 0-9 and a-z), so any words before it open the same page and a changed title
 * never breaks an old link. /post/?id= and /profile/?id= keep working and forward here.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^(?:.*-)?([0-9a-z]{25})$/;
const CODE_LENGTH = 25;
const WORDS_LENGTH = 60;

export const isId = (id: string) => UUID.test(id);

/** The words of an address: lower-case letters and digits joined by hyphens, cut between words. */
export function addressWords(...parts: (string | null | undefined)[]): string {
  const words = parts.join(" ").normalize("NFKD").replace(/[\u0300-\u036f'’]/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  let out = "";
  for (const word of words) {
    const next = out ? out + "-" + word : word.slice(0, WORDS_LENGTH);
    if (next.length > WORDS_LENGTH) break;
    out = next;
  }
  return out;
}

export function idToCode(id: string): string | null {
  return UUID.test(id) ? BigInt("0x" + id.replaceAll("-", "")).toString(36).padStart(CODE_LENGTH, "0") : null;
}

/** The id in the last part of a readable address, or null when it holds none. */
export function idFromAddress(segment: string): string | null {
  const code = CODE.exec(segment.toLowerCase())?.[1];
  if (!code) return null;
  let value = 0n;
  for (const digit of code) value = value * 36n + BigInt(parseInt(digit, 36));
  const hex = value.toString(16).padStart(32, "0");
  return hex.length === 32 ? hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : null;
}

const address = (folder: string, id: string, words: string) => {
  const code = idToCode(id);
  return code && `/${folder}/${words ? words + "-" : ""}${code}/`;
};

/** The page a path belongs to, for our own counts and error reports: a readable address holds a title or a name, which they must not keep. */
export function pageOfPath(pathname: string): string {
  return pathname.replace(/^\/looks\/[^/]+\/?$/, "/post/").replace(/^\/people\/[^/]+\/?$/, "/profile/");
}

export type NamedPost = { id: string; title?: string | null; caption?: string | null; place?: { name?: string | null } | null };
/** Only for posts anyone may open: the title becomes part of the address. */
export function lookAddress(post: NamedPost): string | null {
  const title = post.title?.trim() || (post.caption ?? "").trim().split(/\n/u)[0];
  return address("looks", post.id, addressWords(title.replace(/#[\p{L}\p{N}_]+/gu, " "), post.place?.name));
}
export function personAddress(person: { id: string; displayName?: string | null }): string | null {
  return address("people", person.id, addressWords(person.displayName));
}
