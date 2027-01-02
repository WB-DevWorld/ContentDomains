import { lookAddress, personAddress, type NamedPost } from "./readable-path.ts";

type LinkedPost = NamedPost & { status: string; visibility?: string };

export function safeReturnTo(value: string | null | undefined, account = false): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return "/";
  try {
    const url = new URL(value, "https://matlao.invalid");
    if (url.origin !== "https://matlao.invalid" || /^\/(?:\/|api\/auth(?:\/|$))/.test(url.pathname) || (!account && /^\/account(?:\/|$)/.test(url.pathname))) return "/"; // "/..//x" only turns into "//x" here
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

export function signInPath(returnTo = "/") {
  return "/api/auth/login?returnTo=" + encodeURIComponent(safeReturnTo(returnTo));
}

/** A sign-in that asks for the password again, for sensitive actions and staff work (M-045). */
export function passwordCheckPath(returnTo = "/") {
  return "/api/auth/login?reauth=1&returnTo=" + encodeURIComponent(safeReturnTo(returnTo));
}

/** A sign-in made only to confirm a deletion, or a looser choice about them (M-219). */
export function deletionCheckPath(returnTo = "/") {
  return "/api/auth/login?reauth=deletion&returnTo=" + encodeURIComponent(safeReturnTo(returnTo));
}

/** After a session ran out: ask AccessLobby, without showing any page, whether the person is still signed in (M-051). They stay on their page, also in Account. */
export function quietReturnPath(returnTo = "/") {
  return "/api/auth/login?quiet=1&returnTo=" + encodeURIComponent(safeReturnTo(returnTo, true));
}

export function signupPath(returnTo = "/", invite?: string, adult = false) {
  return "/api/auth/signup?" + joining(returnTo, invite, adult);
}

/** The same answer from somebody who already has an AccessLobby account: signing in finishes it (M-238). */
export function finishJoiningPath(returnTo = "/", invite?: string, adult = false) {
  return "/api/auth/login?" + joining(returnTo, invite, adult);
}

function joining(returnTo: string, invite: string | undefined, adult: boolean) {
  const code = invite ? inviteCodeText(invite) : null;
  return "returnTo=" + encodeURIComponent(safeReturnTo(returnTo, true)) + (code ? "&invite=" + code : "") + (adult ? "&adult=1" : "");
}

/** Invite codes are 10 characters without look-alikes; spaces, dashes and case are ignored (M-066). */
export function inviteCodeText(value: string): string | null {
  const code = value.trim().toUpperCase().replace(/[\s-]/g, "");
  return /^[A-HJ-NP-Z2-9]{10}$/.test(code) ? code : null;
}

/** The current route, including a query and fragment, after open-redirect checks. */
export function routeReturnTo(pathname: string, search = "", hash = "", account = false) {
  const path = pathname.startsWith("/") ? pathname : "/";
  const query = !search || search === "?" ? "" : search.startsWith("?") ? search : "?" + search;
  const fragment = !hash || hash === "#" ? "" : hash.startsWith("#") ? hash : "#" + hash;
  return safeReturnTo(path + query + fragment, account);
}

/**
 * Where the header's Sign in and Create an account lead back to. Pages about signing in are no
 * use once signed in, so they give the page the person first came from, or the feed.
 */
export function headerReturn(here: string) {
  const url = new URL(here.startsWith("/") && !here.startsWith("//") ? here : "/", "https://matlao.invalid");
  if (/^\/account(?:\/|$)/.test(url.pathname)) return profileSignInReturn(url.searchParams.get("next"), url.searchParams.has("next"));
  if (/^\/(?:join|signin-problem|auth-complete)(?:\/|$)/.test(url.pathname)) return safeReturnTo(url.searchParams.get("next"));
  return safeReturnTo(here);
}

/** Profile sign-in returns to /me/ when the page did not ask for another destination. */
export function profileSignInReturn(next: string | null | undefined, supplied: boolean) {
  if (!supplied) return safeReturnTo("/me/");
  return safeReturnTo(next);
}

/** Added to a request about a post that was opened with its link (M-037). */
export function keyQuery(key?: string) {
  return key ? "?key=" + encodeURIComponent(key) : "";
}

/** `key` opens a post shared by link only; keep it wherever a visitor returns to the post. */
export function postPath(post: string | LinkedPost, key?: string) {
  // M-175: a public post has a readable address. One opened with its private link, or not public, keeps its id only.
  if (typeof post !== "string" && !key && !post.visibility && post.status === "published") {
    const readable = lookAddress(post);
    if (readable) return readable;
  }
  const id = typeof post === "string" ? post : post.id;
  return "/post/?id=" + encodeURIComponent(id) + (key ? "&key=" + encodeURIComponent(key) : "");
}

export function profilePath(person: string | { id: string; displayName: string }) {
  if (typeof person !== "string") {
    const readable = personAddress(person);
    if (readable) return readable;
  }
  const id = typeof person === "string" ? person : person.id;
  return "/profile/?id=" + encodeURIComponent(id);
}

export function collectionPath(id: string) {
  return "/collection/?id=" + encodeURIComponent(id);
}

export function feedRequest(input: {
  mode: "discover" | "following" | "surprise";
  seed?: number;
  authorId?: string;
  placeId?: string;
  tag?: string;
  domainId?: string;
  style?: string;
  cursor?: string;
}) {
  const params = new URLSearchParams();
  params.set("mode", input.mode);
  if (input.mode === "surprise" && input.seed !== undefined) params.set("seed", String(input.seed));
  if (input.authorId) params.set("authorId", input.authorId);
  if (input.placeId) params.set("placeId", input.placeId);
  if (input.tag) params.set("tag", input.tag);
  if (input.domainId) params.set("domainId", input.domainId);
  if (input.style) params.set("style", input.style);
  if (input.cursor) params.set("cursor", input.cursor);
  return "/api/posts?" + params.toString();
}

export function isUsableUpload(status: string) {
  return ["uploaded", "processing", "ready"].includes(status);
}

export function publicationMessage(status: string) {
  if (status === "published") return "Your post is live.";
  if (status === "needs_review") return "Your post is waiting for review.";
  if (status === "failed") return "Your post needs attention before it can be published.";
  if (status === "removed") return "This post has been removed.";
  if (status === "hidden") return "Matlao hid this post from public view.";
  if (status === "returned") return "Matlao moved this post back to draft.";
  return "Your post was received. Its media and narration are being checked before publication.";
}

/** A server response must not turn a media source into an executable URL. */
export function safeMediaUrl(value: string | undefined): string | undefined {
  if (!value) return;
  if (value.startsWith("/") && !value.startsWith("//") && !/[\\\r\n]/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* An unavailable asset has no source. */ }
}
