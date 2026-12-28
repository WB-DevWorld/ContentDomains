/**
 * Member invite links and sign-up sources (M-090), browser side.
 *
 * - A visitor who arrives by a tagged link (a member's `?ref=` key, an invite code on /join/, or
 *   utm_source / utm_medium / utm_campaign) gets a first-party `matlao_src` cookie for 30 days.
 *   The latest tagged link wins. The API reads it once, when that visitor creates an account,
 *   records the source and clears it. No other site sees it and it holds no personal data.
 * - A signed-in member's shared post and profile links carry their `ref` key, so a friend who
 *   joins from one is counted as theirs.
 */
import { pageOfPath } from "./readable-path.ts";

export const SOURCE_COOKIE = "matlao_src";
export const SOURCE_DAYS = 30;
const KEY = /^[A-HJ-NP-Z2-9]{8}$/;
const CODE = /^[A-HJ-NP-Z2-9]{10}$/;
const TAG = /^[A-Za-z0-9 ._+-]{1,64}$/;

/** The cookie value for a landing URL, or null when the URL carries no tag worth keeping. */
export function sourceFromUrl(url: URL): string | null {
  const params = url.searchParams;
  const ref = (params.get("ref") ?? "").toUpperCase();
  const code = url.pathname.replace(/\/$/, "") === "/join" ? (params.get("code") ?? "").toUpperCase().replace(/[\s-]/g, "") : "";
  const out = new URLSearchParams();
  if (KEY.test(ref)) out.set("ref", ref);
  if (CODE.test(code)) out.set("code", code);
  for (const [name, short] of [["utm_source", "us"], ["utm_medium", "um"], ["utm_campaign", "uc"]] as const) {
    const value = (params.get(name) ?? "").trim().toLowerCase();
    if (TAG.test(value)) out.set(short, value);
  }
  if (!out.size) return null;
  const page = pageOfPath(url.pathname);
  if (/^\/(?!\/)[A-Za-z0-9/_.-]{0,199}$/.test(page)) out.set("lp", page);
  return out.toString();
}

/** Remembers the current page's tag, if it has one. Safe to call on every navigation. */
export function rememberSource(location: Location = window.location) {
  const value = sourceFromUrl(new URL(location.href));
  if (!value) return;
  document.cookie = SOURCE_COOKIE + "=" + encodeURIComponent(value) + "; Path=/; Max-Age=" + SOURCE_DAYS * 86400 + "; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
}

let known: { scope: string; key: string } | null = null;
/** The signed-in account's link key, once the invites endpoint has answered. */
export function setReferralKey(scope: string, key: string | null) { known = key && KEY.test(key) ? { scope, key } : null; }
export function referralKeyFor(scope: string | undefined) { return scope && known?.scope === scope ? known.key : null; }

/** Adds `ref=KEY` to a same-site link, unless it already has one. */
export function withReferral(href: string, key: string | null): string {
  if (!key) return href;
  try {
    const url = new URL(href);
    if (url.searchParams.has("ref")) return href;
    url.searchParams.set("ref", key);
    return url.href;
  } catch { return href; }
}

export function joinLink(origin: string, invite: { code?: string; ref?: string | null }) {
  if (invite.code) return origin + "/join/?code=" + invite.code;
  return origin + "/join/" + (invite.ref ? "?ref=" + invite.ref : "");
}

/** The words sent with an invite. The link goes last, so WhatsApp shows its preview. */
export function inviteMessage(link: string, single: boolean) {
  return "Join me on Matlao, where we share hair inspiration and the story behind every look. "
    + (single ? "This invite lets one person join: " : "Here is my invite link: ") + link;
}

/** The same words to one person by name (M-216). The member can change them before sending. */
export function personalInvite(name: string, link: string, single: boolean) {
  const who = name.replace(/\s+/g, " ").trim();
  const words = inviteMessage(link, single);
  return who ? `Hi ${who}, j${words.slice(1)}` : words;
}

type SentCode = { code: string; status: string; sent?: boolean; sentTo?: string | null };
/** Codes the member can still give to somebody: unused, and not already sent to a contact (M-216). */
export function freeCodes<T extends SentCode>(codes: T[]): T[] { return codes.filter(item => item.status === "available" && !item.sent && !item.sentTo); }

/** An unused code in words. It names somebody only to the account that sent it. */
export function unusedCodeText(item: { sent?: boolean; sentTo?: string | null }) {
  return item.sentTo ? `Sent to ${item.sentTo}, not used yet` : item.sent ? "Already sent, not used yet" : "Not used yet";
}

export function postInviteMessage(postUrl: string, link: string | null) {
  return "I just posted this on Matlao: " + postUrl + (link ? "\n\nJoin me there with my invite: " + link : "");
}

/** WhatsApp's own share address: opens the app on phones and WhatsApp Web on computers. */
export function whatsAppUrl(text: string) { return "https://wa.me/?text=" + encodeURIComponent(text); }

/** Hiding an invite card lasts 14 days on this device; it then comes back once. */
export const NUDGE_HIDE_DAYS = 14;
export function nudgeHidden(place: string, now = Date.now(), storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage) {
  try { return Number(storage?.getItem("matlao.invite-hidden." + place) ?? 0) > now; } catch { return false; }
}
export function hideNudge(place: string, now = Date.now()) {
  try { localStorage.setItem("matlao.invite-hidden." + place, String(now + NUDGE_HIDE_DAYS * 86400000)); } catch { /* Private mode: it stays hidden for this visit only. */ }
}

export type InvitePeriod = "day" | "week" | "month" | "year";
const PERIOD_WORD: Record<InvitePeriod, string> = { day: "day", week: "week", month: "month", year: "year" };

/**
 * The panel's one-line explanation. Invite-only is a switch staff turn on and off (sometimes
 * several times a year), and the number and how often it renews are admin settings (M-106).
 */
export function invitePanelText(inviteOnly: boolean, perPeriod: number, period: InvitePeriod = "month"): string {
  if (!inviteOnly) return "Anyone can join Matlao right now. Send your link, and everyone who joins with it is counted here.";
  const word = PERIOD_WORD[period] ?? "month";
  const allowance = perPeriod === 0 ? `No new invites are being added ${word === "day" ? "today" : "this " + word}.`
    : `You get ${perPeriod === 1 ? "1 new invite" : `${perPeriod} new invites`} every ${word}.`;
  return `Matlao is invite only at the moment, so an invite from you is the way in. Each one lets one friend join. ${allowance}`;
}

/** Long code lists (many invites per period) show this many at first, unused ones first. */
export const CODES_SHOWN = 3;
export function orderedCodes<T extends { status: string }>(codes: T[]): T[] {
  const rank = (status: string) => status === "available" ? 0 : status === "used" ? 1 : 2;
  return codes.map((code, index) => ({ code, index })).sort((a, b) => rank(a.code.status) - rank(b.code.status) || a.index - b.index).map(x => x.code);
}
