"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import type { Page, PlaceSearch as PlacesFound, Post } from "./contracts";
import { safeMediaUrl } from "./mode";
import { budgetMinor, formatMinor } from "./promotion-rules";
import { NOT_A_PROMISE, budgetChoices, isPaused, moneyInput, pausedText, shortMoney, viewsText, type Placement } from "./promote-plan";
import { useResource } from "./resource";
import "./promote.css";

// Shared by the Promote pages (M-148): what the server answers, and the few controls every
// page uses, so choosing a post, a place or a budget works the same everywhere.

export type Terms = {
  currency: string; baseImpressionMicros: number; clickMultiplier: number; enquiryMultiplier: number; basePriceApproved: boolean;
  minimumBudgetMinor: number; maximumBudgetMinor: number; deliveryDays: number; attributionHours: number; settleWithinHours: number;
  viewabilityPercent: number; viewabilityMs: number; extensionsAllowed: number; requireMeasuredAudience: boolean; countries: Record<string, string>;
};
export type Campaign = {
  id: string; status: string; simulated: boolean; post: { id: string; title: string; creator: { id: string; displayName: string } };
  country: string; place: { id: string; name: string } | null; beneficiary: { displayName: string; offeringName: string } | null;
  currency: string; budgetMinor: number; deliveryDays: number; paymentUrl: string | null; endsAt: string | null; canExtend: boolean; unspentMinor: number;
  /** The prices it was paid at, which a later price change does not touch. */
  baseImpressionMicros: number; maxMultiple: number;
  targeting: { interests: string[]; hours: number[]; frequencyCap: number; placements: Placement[] }; canChangeAudience: boolean;
  decisionReason: string | null; createdAt: string; paidFromPlanCredit?: boolean; note?: string | null;
  delivery: { impressions: number; clicks: number; enquiries: number; spentMicros: number; reservedMicros: number;
    /** Paid bookings with the payer, by members who saw it. Never charged. Null for somebody else's post or service. */ bookings: number | null };
  settlement: null | { refundMinor: number | null; refundReason: string | null; refundStatus: string; deliveredImpressions: number | null };
};
export type PlanCredit = { month: string; plan: string | null; currency: string; grantedMinor: number; usedMinor: number; availableMinor: number; reason: string | null; lapsesAt: string };
export type OwnPost = { id: string; title: string; place: string };
export type Mine = {
  terms: Terms; checkout: { reason: string | null; soldHere?: boolean; simulated: boolean; mode: string }; canBuy: boolean; buyReason: string | null; allowOthers: boolean;
  posts: OwnPost[]; campaigns: Campaign[];
  /** M-131: this month's Promote credit from a paid Pro, Max or Ultra plan. */
  planCredit?: PlanCredit | null;
};
export type PostOptions = {
  post: null | { id: string; title: string; creator: { id: string; displayName: string }; place: string; own: boolean }; allowed: boolean; reason: string | null;
  beneficiaries: { offeringId: string; accountId: string; displayName: string; offeringName: string; kind: string; own: boolean }[]; defaultBeneficiary: string | null;
};
export type ChosenPlace = { id: string; name: string };
type Place = { id: string; name: string; parentName?: string };

export const creditEnds = (credit: PlanCredit) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Accra" }).format(new Date(Date.parse(credit.lapsesAt) - 1));

/** The small picture of a post, or nothing while there is none to show. */
export function pictureOf(post: Pick<Post, "media"> | null | undefined): string | null {
  const item = post?.media?.find(media => media.kind !== "audio");
  return safeMediaUrl(item?.smallUrl ?? item?.posterUrl ?? (item?.kind === "image" ? item.url : undefined)) ?? null;
}
/** Pictures of the member's own newest posts, by post id. Only decoration: pages work without them. */
export function usePostPictures(enabled: boolean, scope: string): Record<string, string> {
  const own = useResource<Page<Post>>(enabled ? "/api/my/posts" : null, scope);
  const pictures: Record<string, string> = {};
  for (const post of own.data?.items ?? []) { const url = pictureOf(post); if (url) pictures[post.id] = url; }
  return pictures;
}
export function PostPicture({ url, size = "tile" }: { url: string | null | undefined; size?: "tile" | "small" }) {
  return <span className={"prm-picture is-" + size}>{url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <Icon name="studio" size={size === "small" ? 20 : 28} />}</span>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link className="prm-back" href={href}><span aria-hidden="true">‹</span> {children}</Link>;
}

/** Said once at the top while no real payment can be made here. */
export function PayingNotice({ mine }: { mine: Mine }) {
  if (isPaused(mine.checkout)) return <p className="mb-test" role="note">{pausedText(mine.checkout, "Promoting is paused right now. You can look around, but nothing can be paid for.")}</p>;
  if (mine.checkout.simulated) return <p className="mb-test" role="note">Test site: payments here are simulated. No real money is used.</p>;
  if (!mine.terms.basePriceApproved) return <p className="mb-test" role="note">You can look around, but paying to promote isn’t open yet.</p>;
  return null;
}

/** Type a town or area, tap it in the list. Used on its own or beside a country. */
export function PlaceSearch({ country, countryName, label = "Which town or area?", focus = false, onPick }: { country: string; countryName: string; label?: string; /** Take the focus when it replaces the control just pressed. */ focus?: boolean; onPick: (place: ChosenPlace) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: Place[] } | null>(null);
  const [issue, setIssue] = useState("");
  const wanted = query.trim();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) field.current?.focus(); }, [focus]);
  useEffect(() => {
    setIssue("");
    if (wanted.length < 2) { setFound(null); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<PlacesFound>(`/api/places?q=${encodeURIComponent(wanted)}&countryCode=${encodeURIComponent(country)}`, { signal: controller.signal })
        .then(answer => setFound({ query: wanted, items: [...(answer.broad ?? []).filter(place => place.kind !== "region" && place.kind !== "country"), ...answer.items].slice(0, 8) }))
        .catch(error => { if (!controller.signal.aborted) setIssue(errorText(error)); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [wanted, country]);
  return <div className="prm-place">
    <label className="ct-field">{label}
      <input ref={field} type="search" value={query} placeholder="Type a name, for example Osu" autoComplete="off" onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
    </label>
    <div aria-live="polite">
      {found && !found.items.length && <p className="ct-muted">We couldn’t find “{found.query}” in {countryName}. Check the spelling or try a bigger town nearby.</p>}
      {found && found.items.length > 0 && <ul className="prm-place-list" aria-label="Matching places">{found.items.map(place => <li key={place.id}>
        <button type="button" onClick={() => { onPick({ id: place.id, name: place.parentName ? `${place.name}, ${place.parentName}` : place.name }); setQuery(""); setFound(null); }}><Icon name="pin" size={18} /><span><strong>{place.name}</strong>{place.parentName ? <small>{place.parentName}</small> : null}</span></button>
      </li>)}</ul>}
    </div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}

/** Three ready budgets and "Another amount". `maxMultiple` is the dearest result one view can become; null while the post's own answer is on its way, so no range is shown that would change. */
export function BudgetChoice({ terms, value, onChange, maxMultiple, legend }: { terms: Terms; value: string; onChange: (next: string) => void; maxMultiple: number | null; legend: string }) {
  const name = useId();
  const choices = budgetChoices(terms.minimumBudgetMinor, terms.maximumBudgetMinor);
  const minor = budgetMinor(value);
  const buys = (amount: number) => maxMultiple === null ? "Working out the views…" : `Buys ${viewsText(amount, terms.baseImpressionMicros, maxMultiple)}`;
  const [other, setOther] = useState(() => minor === null || !choices.includes(minor));
  const problem = minor === null ? "Type an amount in numbers, for example 20." : minor < terms.minimumBudgetMinor ? `The smallest budget is ${shortMoney(terms.currency, terms.minimumBudgetMinor)}.`
    : minor > terms.maximumBudgetMinor ? `The biggest budget is ${shortMoney(terms.currency, terms.maximumBudgetMinor)}.` : "";
  return <fieldset className="prm-options"><legend className="sf-sr">{legend}</legend>
    {choices.map(choice => <label key={choice} className="prm-option">
      <input type="radio" name={name} checked={!other && minor === choice} onChange={() => { setOther(false); onChange(moneyInput(choice)); }} />
      <span><strong>{shortMoney(terms.currency, choice)}</strong><small>{buys(choice)}</small></span>
    </label>)}
    <label className="prm-option">
      <input type="radio" name={name} checked={other} onChange={() => setOther(true)} />
      <span><strong>Another amount</strong>{!other && <small>You choose</small>}</span>
    </label>
    {other && <label className="ct-field prm-amount">Your budget in {terms.currency}
      <input inputMode="decimal" value={value} aria-invalid={Boolean(value && problem)} aria-describedby={name + "-note"} onChange={event => onChange(event.target.value)} />
      <small id={name + "-note"} className={value && problem ? "ct-error-text" : "ap-hint"}>{value && problem ? problem : minor !== null && !problem ? buys(minor) : `From ${shortMoney(terms.currency, terms.minimumBudgetMinor)}`}</small>
    </label>}
    <p className="prm-note">{NOT_A_PROMISE}</p>
  </fieldset>;
}
export function budgetReady(terms: Terms, value: string): number | null {
  const minor = budgetMinor(value);
  return minor !== null && minor >= terms.minimumBudgetMinor && minor <= terms.maximumBudgetMinor ? minor : null;
}

/** The refund rule in the owner's words (M-099, M-100), next to every pay button. */
export function PayRules({ credit = false }: { credit?: boolean }) {
  if (credit) return <p className="prm-fine">We check every promotion before it runs. If we don’t approve it, the full amount goes back to that month’s plan credit.</p>;
  return <p className="prm-fine">We check every promotion before it runs. If we don’t approve it, the full amount goes to your Matlao wallet. Payments are not refunded as cash.</p>;
}

type WalletTopUp = { available: boolean; reason: string | null; simulated: boolean; minimumMinor: number; maximumMinor: number; maximumBalanceMinor: number };
type PendingTopUp = { id: string; amountMinor: number; currency: string; status: string; paymentUrl: string | null };
export type WalletBrief = { currency: string; balanceMinor: number; payPromotions: boolean; topUp?: WalletTopUp; pending?: PendingTopUp[]; rules?: string[] };

/** Not enough in the wallet: add exactly what is missing, without leaving to fill in another form. */
export function AddMoney({ wallet, needMinor, csrfToken, onError, reload, leaving }: {
  wallet: WalletBrief; needMinor: number; csrfToken: string; onError: (message: string) => void; reload: () => void;
  /** Called before the member goes to pay, where the choices are kept for the way back. */ leaving?: () => void;
}) {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  // Coming back from the payment page can restore this page exactly as it was left.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => { if (event.persisted) { setBusy(false); reload(); } };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [reload]);
  const money = (minor: number) => formatMinor(wallet.currency, minor);
  const missing = needMinor - wallet.balanceMinor;
  const top = wallet.topUp;
  const waiting = wallet.pending?.[0];
  // A second top-up would replace this one, and money paid into a replaced one needs staff to sort out.
  if (waiting) return <div className="prm-short" role="status">
    <p><strong>{waiting.status === "needs_review" ? `We’re checking your ${money(waiting.amountMinor)} payment.` : `We’re waiting for your ${money(waiting.amountMinor)} payment.`}</strong> {waiting.status === "needs_review" ? "You’ll get a notice in Activity. Please don’t pay again." : "If you have paid, it can take a few minutes to arrive. Please don’t pay again."}</p>
    <div className="mb-actions"><button type="button" className="ct-button" onClick={reload}>Check again</button>{waiting.paymentUrl && <a className="ct-button ct-button-soft" href={waiting.paymentUrl} onClick={leaving}>Continue that payment</a>}</div>
    {waiting.status !== "needs_review" && <p className="prm-fine">Didn’t pay? You can cancel it in <Link href="/wallet/" onClick={leaving}>your wallet</Link>.</p>}
  </div>;
  if (top && needMinor > top.maximumBalanceMinor) return <div className="prm-short"><p>A wallet holds up to {money(top.maximumBalanceMinor)}, so it can’t pay {money(needMinor)} at once. Choose a smaller budget.</p></div>;
  if (!top || !top.available || top.simulated) return <div className="prm-short">
    <p>Your wallet has {money(wallet.balanceMinor)}. You need {money(missing)} more.</p>
    {top && !top.available ? <p className="ct-muted">{top.reason}</p> : <Link className="ct-button" href="/wallet/" onClick={leaving}>Add money to your wallet</Link>}
  </div>;
  const amount = Math.min(Math.max(missing, top.minimumMinor), top.maximumMinor);
  async function add() {
    setBusy(true); onError("");
    try {
      // Another tab may have started or finished a payment since this page was read.
      const now = await api<WalletBrief>("/api/wallet");
      if (now.pending?.length || now.balanceMinor !== wallet.balanceMinor) { setBusy(false); reload(); return; }
      const started = await api<{ paymentUrl: string | null }>("/api/wallet/top-ups", { method: "POST", csrfToken, body: { amount: moneyInput(amount), acceptRules: accepted } });
      if (!started.paymentUrl) throw new Error("The payment page did not open. Open your wallet to finish adding money.");
      leaving?.();
      window.location.assign(started.paymentUrl);
    } catch (error) { onError(errorText(error)); setBusy(false); reload(); }
  }
  return <div className="prm-short">
    <p>{wallet.balanceMinor > 0 ? <>Your wallet has {money(wallet.balanceMinor)}. </> : null}Add {money(amount)} to your Matlao wallet first{leaving ? ", then come back here to finish. We’ll keep your choices." : ". Then come back to choose your posts and pay."}{amount > missing ? ` ${money(top.minimumMinor)} is the least you can add.` : amount < missing ? ` That is the most you can add in one payment, so you’ll need another after it.` : ""}</p>
    {Boolean(wallet.rules?.length) && <details className="prm-details"><summary>Wallet rules</summary><ul className="prm-rules">{wallet.rules!.map(rule => <li key={rule}>{rule}</li>)}</ul></details>}
    <label className="ct-check"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /> <span>I accept the <a href="/wallet/rules/" target="_blank" rel="noopener">wallet rules<span className="sf-sr"> (opens in a new tab)</span></a>. This money normally can’t be withdrawn or refunded.</span></label>
    <button type="button" className="ct-button prm-main" disabled={busy || !accepted} onClick={() => void add()}>{busy ? "Opening payment…" : `Add ${money(amount)} by card or Mobile Money`}</button>
  </div>;
}
