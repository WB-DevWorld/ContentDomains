import type { PayingNow } from "./sales";
import { MICROS_PER_MINOR, formatMinor } from "./promotion-rules.ts";

// Promote, step by step (M-148): the plain rules behind the short pages, apart from React so
// tests can import them. The server still decides every price, limit and payment.

export type PromoteStep = "who" | "budget" | "pay";
export const PROMOTE_STEPS: PromoteStep[] = ["who", "budget", "pay"];
export const promoteStep = (value: string | null): PromoteStep => (PROMOTE_STEPS.includes(value as PromoteStep) ? value as PromoteStep : "who");
export function promoteHref(postId: string, step: PromoteStep = "who") {
  return "/promote/?post=" + encodeURIComponent(postId) + (step === "who" ? "" : "&step=" + step);
}

/** Up to three ready-made budgets, starting from the smallest allowed one. */
export function budgetChoices(minimumMinor: number, maximumMinor: number): number[] {
  return [1, 2, 5].map(times => minimumMinor * times).filter((minor, index) => index === 0 || minor <= maximumMinor);
}

/** GHS 15 rather than GHS 15.00 where nothing is being charged yet. */
export function shortMoney(currency: string, minor: number): string {
  return minor % 100 === 0 ? `${currency} ${(minor / 100).toLocaleString("en-GB")}` : formatMinor(currency, minor);
}
/** Minor units as the plain decimal the server reads: 1550 → "15.50". */
export const moneyInput = (minor: number) => minor % 100 === 0 ? String(minor / 100) : `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;

/** Fewest views a budget buys (everyone acts on it) and most (nobody does). */
export function viewRange(minor: number, baseMicros: number, maxMultiple: number): { least: number; most: number } {
  const micros = minor * MICROS_PER_MINOR;
  return { least: Math.floor(micros / (baseMicros * maxMultiple)), most: Math.floor(micros / baseMicros) };
}
const count = (value: number) => value.toLocaleString("en-GB");
export function viewsText(minor: number, baseMicros: number, maxMultiple: number): string {
  const { least, most } = viewRange(minor, baseMicros, maxMultiple);
  return least === most ? `about ${count(least)} views` : `about ${count(least)} to ${count(most)} views`;
}
/**
 * Said beside every range before paying (M-226): the range comes from the prices alone, never from
 * how many people visit Matlao, so its limit is said in the same breath.
 */
export const NOT_A_PROMISE = "This is what your budget can buy, not a promise. If fewer people view posts in the places and interests you choose, you will get fewer views.";
/** Only these two answers close every way to pay: paused, or not sold in this country (M-235). The others just name the way that is open (M-142). */
export const isPaused = (checkout: PayingNow) => checkout.soldHere === false || stopsOpenPayment(checkout);
/** Only a pause stops a payment already open; where promotions are not sold any more it can still be finished (M-235). */
export const stopsOpenPayment = ({ reason }: PayingNow) => /promotions are paused/i.test(reason ?? "");
export const pausedText = ({ reason, soldHere }: PayingNow, paused: string) => soldHere === false && reason ? reason : paused;

/** During and after a run: what was counted, beside what the budget buys at the prices it was paid at (M-226). */
export function viewsSoFar(views: number, running: boolean, range: string): string {
  return `${count(views)} ${views === 1 ? "view" : "views"} ${running ? "so far" : "in all"}. Your budget ${running ? "can" : "could"} buy ${range}.`;
}
/** The part of the budget used, for the bar and in words: something spent never reads as 0%, nor something left as 100%. */
export function budgetUsed(spentMicros: number, budgetMinorUnits: number): { percent: number; text: string } {
  const exact = budgetMinorUnits > 0 ? spentMicros / (budgetMinorUnits * MICROS_PER_MINOR) * 100 : 0;
  if (exact > 0 && exact < 1) return { percent: 1, text: "less than 1%" };
  const percent = exact >= 100 ? 100 : Math.min(99, Math.round(exact));
  return { percent, text: `${percent}%` };
}

// ---------- Who sees it, and where ----------

export type Placement = "search" | "feed" | "people";
export const PLACEMENTS: [Placement, string][] = [["search", "Explore results"], ["feed", "Feed"], ["people", "People lists"]];
/** The whole audience of a promotion, as the server reads it. */
export type AudienceRequest = { country: string; placeId: string | null; interests: string[]; hours: number[]; frequencyCap: number; placements: Placement[] };
/** Where the choices can really show. Only Explore knows which area somebody looks at, so one area always includes it. */
export function placementsOf(chosen: string[], own: boolean, oneArea: boolean): Placement[] {
  const kept = PLACEMENTS.map(([key]) => key).filter(key => chosen.includes(key) && (key !== "people" || own));
  return !kept.length || oneArea && !kept.includes("search") ? ["search", ...kept] : kept;
}
/** Where a promotion shows on a phone and on a laptop, in the words of the pages themselves. */
export function whereItShows(placements: string[], place: string | null): string[] {
  if (place && !placements.includes("search")) return [`It can’t show yet: a promotion for one area shows only in Explore, and Explore isn’t chosen. Open “Change who sees it” and save to add it.`];
  if (place) return [`On phones and laptops: in Explore, when people look at posts from ${place}. A promotion for one area doesn’t show in the Feed.`];
  const explore = placements.includes("search"), feed = placements.includes("feed"), people = placements.includes("people");
  const list = (parts: string[]) => parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "";
  const both = [...(explore ? ["in Explore when people search or filter"] : []), ...(people ? ["in people lists"] : [])];
  if (!feed) return [`On phones and laptops: ${list(both)}.`];
  return [
    `On a phone: ${list([...both, "in the Feed after several other posts"])}.`,
    `On a laptop: ${list([...both, "in the Feed after several other posts", "beside the Feed"])}.`,
    "If your post is already in someone’s Feed, it isn’t repeated between their posts as Sponsored.",
  ];
}
/** A wider or different audience that Matlao's own counts say would reach more people. */
export type Idea = { kind: "country" | "place" | "interests" | "hours" | "placements" | "widest"; name: string | null; added?: Placement[]; audience: AudienceRequest };
export function ideaText(idea: Idea): string {
  if (idea.kind === "country") return `Show it in all of ${idea.name}`;
  if (idea.kind === "place") return `Show it in ${idea.name} instead`;
  if (idea.kind === "widest") return `Show it to everyone in ${idea.name}, all day, everywhere it can show`;
  if (idea.kind === "interests") return "Show it to people with any interest";
  if (idea.kind === "hours") return "Show it all day";
  return `Also show it in ${PLACEMENTS.filter(([key]) => idea.added?.includes(key)).map(([key, label]) => key === "feed" ? "the Feed" : label).join(" and ")}`;
}

// ---------- Booked days ----------

/** 2027-01-02 as "Sat 2 Jan 2027". */
export const dayText = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z")).replace(",", "");
/** Booked days as runs: "Fri 1 Jan 2027 to Sun 3 Jan 2027, Fri 8 Jan 2027". */
export function daysText(days: string[]): string {
  const runs: [string, string][] = [];
  for (const day of [...days].sort()) {
    const last = runs.at(-1);
    if (last && Date.parse(day) - Date.parse(last[1]) === 86_400_000) last[1] = day; else runs.push([day, day]);
  }
  return runs.map(([from, to]) => from === to ? dayText(from) : `${dayText(from)} to ${dayText(to)}`).join(", ");
}

/** What a member reads for each stage of a promotion. */
export const STATUS_WORD: Record<string, string> = {
  draft: "Not paid yet", awaiting_payment: "Waiting for payment", in_review: "Being checked", active: "Running", ended: "Finished", settled: "Finished",
  declined: "Not approved", cancelled: "Cancelled", suspended: "Stopped", needs_review: "Checking payment",
};
/** How many promotions share this one's payment (M-108), read from the server's own note; 1 when it stands alone. */
export const boughtTogether = (note: string | null | undefined) => Number(/^One of (\d+) campaigns bought together/.exec(note ?? "")?.[1] ?? 1);
export const isUnpaid = (status: string) => status === "draft" || status === "awaiting_payment";
export const isLive = (status: string) => status === "active" || status === "in_review" || status === "needs_review";

// ---------- Progress kept on this device ----------
// Adding money happens on the payment company's page, so the choices wait here for a day.

export type PromoteChoices = {
  postId: string; country: string; place: { id: string; name: string } | null; budget: string;
  /** null: the post's own service, when it has one. "" : count no enquiries. */
  countFor: string | null; interests: string[]; dayparts: string[]; placements: string[]; weekly: number;
};
/** `adding`: the member left to add money, so the wallet page offers the way back. */
export type PromoteProgress = { owner: string; at: number; choices: PromoteChoices; draft: { id: string; key: string } | null; adding?: boolean };
const KEY = "matlao:promote";
export const PROGRESS_MS = 24 * 3_600_000;
const ID = /^[0-9a-f-]{36}$/i;
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 20 && value.every(item => typeof item === "string" && item.length <= 60);

export function parseProgress(raw: string | null, owner: string, now: number): PromoteProgress | null {
  try {
    const saved = JSON.parse(raw ?? "") as PromoteProgress;
    const c = saved?.choices;
    if (!saved || saved.owner !== owner || typeof saved.at !== "number" || now - saved.at > PROGRESS_MS || saved.at - now > 60_000) return null;
    if (!c || !ID.test(c.postId) || !/^[A-Z]{2}$/.test(c.country) || typeof c.budget !== "string" || c.budget.length > 12) return null;
    if (c.place !== null && (!c.place || !ID.test(c.place.id) || typeof c.place.name !== "string")) return null;
    if (c.countFor !== null && typeof c.countFor !== "string") return null;
    if (!strings(c.interests) || !strings(c.dayparts) || !strings(c.placements) || !Number.isInteger(c.weekly) || c.weekly < 1 || c.weekly > 7) return null;
    if (saved.draft && (!ID.test(saved.draft.id) || typeof saved.draft.key !== "string")) return null;
    return { owner, at: saved.at, choices: c, draft: saved.draft ?? null, adding: saved.adding === true };
  } catch { return null; }
}
export function readProgress(owner: string, now = Date.now()): PromoteProgress | null {
  try { return parseProgress(localStorage.getItem(KEY), owner, now); } catch { return null; }
}
export function saveProgress(progress: PromoteProgress) { try { localStorage.setItem(KEY, JSON.stringify(progress)); } catch { /* private mode: the page still works */ } }
export function clearProgress() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } }
