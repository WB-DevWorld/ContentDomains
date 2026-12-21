"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { BillingNameField, useBillingName } from "./BillingName";
import { Loading, Problem } from "./Shell";
import { postPath } from "./mode";
import { budgetMinor, formatMicros, formatMinor, guaranteedImpressions, priceTable, STATUS_HELP } from "./promotion-rules";
import "./v10-promote.css";
import { ReachSummary, SponsorSpots, TargetingFields, hoursOf, useSponsorSpotsData, type Reach, type Targeting } from "./SponsorSpots";
import { QuickQuestion } from "./QuickQuestion";

// Promote (M-058): the v10 "Promote a post" page on a real server campaign. Prices, the
// guarantee, review, delivery and refunds are decided and recorded by the server; this
// page shows them. On staging the payment step is a labelled simulation (M-056).
type Terms = {
  currency: string; baseImpressionMicros: number; clickMultiplier: number; enquiryMultiplier: number; basePriceApproved: boolean;
  minimumBudgetMinor: number; maximumBudgetMinor: number; deliveryDays: number; attributionHours: number; settleWithinHours: number;
  viewabilityPercent: number; viewabilityMs: number; extensionsAllowed: number; maxSponsoredSlots: number; feedRailSlots?: number; requireMeasuredAudience: boolean;
  minimumWeeklyViewers: number; countries: Record<string, string>;
};
type Campaign = {
  id: string; status: string; statusLabel: string; simulated: boolean; post: { id: string; title: string; creator: { id: string; displayName: string } };
  country: string; place: { id: string; name: string } | null; beneficiary: { displayName: string; offeringName: string } | null;
  currency: string; budgetMinor: number; baseImpressionMicros: number; maxMultiple: number; guaranteedImpressions: number; audienceMeasured: boolean;
  deliveryDays: number; paymentUrl: string | null; startsAt: string | null; endsAt: string | null; settlesAt: string | null; canExtend: boolean; unspentMinor: number;
  decisionReason: string | null; note: string | null; createdAt: string;
  delivery: { impressions: number; clicks: number; enquiries: number; spentMicros: number; reservedMicros: number; availableMicros: number };
  settlement: null | { refundMinor: number | null; refundReason: string | null; refundStatus: string; deliveredImpressions: number | null };
};
type Mine = {
  terms: Terms; checkout: { reason: string | null; simulated: boolean; mode: string }; canBuy: boolean; buyReason: string | null; allowOthers: boolean;
  posts: { id: string; title: string; place: string }[]; campaigns: Campaign[];
  /** M-131: this month's Promote credit from a paid Pro, Max or Ultra plan. */
  planCredit?: PlanCredit | null;
};
type PlanCredit = { month: string; plan: string | null; currency: string; grantedMinor: number; usedMinor: number; availableMinor: number; reason: string | null; lapsesAt: string };
type Beneficiary = { offeringId: string; accountId: string; displayName: string; offeringName: string; kind: string; own: boolean };
type PostOptions = { post: null | { id: string; title: string; creator: { id: string; displayName: string }; place: string; own: boolean }; allowed: boolean; reason: string | null; beneficiaries: Beneficiary[]; defaultBeneficiary: string | null };
type Place = { id: string; name: string; parentName?: string };
type WalletBrief = { currency: string; balanceMinor: number; payPlans: boolean; payPromotions: boolean };
type Quote = { reach?: Reach; guaranteedImpressions: number; maxMultiple: number; audience: { viewers: number; viewerDays: number; measured: boolean; problem: string | null }; checkout: { reason: string | null; simulated: boolean } };

const creditEnds = (credit: PlanCredit) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Africa/Accra" }).format(new Date(Date.parse(credit.lapsesAt) - 1));
const date = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Accra" }).format(new Date(value)) + " GMT";

export default function Promote() {
  return <AccountRequired><PromoteContent /></AccountRequired>;
}

function PromoteContent() {
  const { session } = useSession();
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, viewerScope(session));
  // M-100: the Matlao wallet can pay for a campaign.
  const wallet = useResource<WalletBrief>(session ? "/api/wallet" : null, viewerScope(session));
  const billing = useBillingName();
  // Started here, with the page's own reads, so "Sponsor a page" adds no second round (EA-041).
  const sponsorReads = useSponsorSpotsData(session ? viewerScope(session) : null);
  const [postId, setPostId] = useState("");
  const [country, setCountry] = useState("GH");
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [placeId, setPlaceId] = useState("");
  const [budget, setBudget] = useState("");
  const [beneficiary, setBeneficiary] = useState<string | null>(null);
  // M-132 targeting: where it shows, interests, time of day and days a week per person.
  const [placements, setPlacements] = useState<string[]>(["search", "feed"]);
  const [targeting, setTargeting] = useState<Targeting>({ interests: [], dayparts: [] });
  const [weekly, setWeekly] = useState("7");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const data = mine.data;

  useEffect(() => { const requested = new URLSearchParams(location.search).get("post"); if (requested) setPostId(requested); }, []);
  useEffect(() => { if (!postId && data?.posts[0]) setPostId(data.posts[0].id); }, [data, postId]);
  useEffect(() => { if (data && !budget) setBudget(String(data.terms.minimumBudgetMinor / 100)); }, [data, budget]);
  const options = useResource<PostOptions>(session && /^[0-9a-f-]{36}$/i.test(postId) ? `/api/promotions/posts/${encodeURIComponent(postId)}` : null, viewerScope(session));
  useEffect(() => { setBeneficiary(null); setQuote(null); }, [postId]);
  useEffect(() => { setQuote(null); }, [country, placeId, budget, beneficiary, placements, targeting, weekly]);

  if (mine.error) return <div className="ct-page"><Problem message={mine.error} retry={mine.reload} /></div>;
  if (!data || !session) return <div className="ct-page"><Loading text="Opening Promote…" /></div>;
  const terms = data.terms;
  const chosenBeneficiary = beneficiary ?? options.data?.defaultBeneficiary ?? "";
  const minor = budgetMinor(budget);
  const maxMult = chosenBeneficiary ? terms.enquiryMultiplier : terms.clickMultiplier;
  const guarantee = minor === null ? null : guaranteedImpressions(minor, terms.baseImpressionMicros, maxMult);
  const ownPost = data.posts.some(post => post.id === postId);
  const shownIn = placements.filter(item => item !== "people" || ownPost);
  const request = { postId, country, placeId: placeId || null, budget, beneficiaryOfferingId: chosenBeneficiary || null,
    placements: shownIn.length ? shownIn : ["search"], interests: targeting.interests, hours: hoursOf(targeting.dayparts), frequencyCap: Number(weekly) };

  async function run<T>(fn: () => Promise<T>, done: string) {
    setBusy(true); setIssue(""); setNotice("");
    try { await fn(); setNotice(done); mine.reload(); wallet.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function findPlaces() {
    if (placeQuery.trim().length < 2) return;
    try { setPlaces((await api<{ items: Place[] }>(`/api/places?q=${encodeURIComponent(placeQuery.trim())}&countryCode=${encodeURIComponent(country)}`)).items); }
    catch (error) { setIssue(errorText(error)); }
  }
  async function review() {
    setBusy(true); setIssue(""); setNotice("");
    try { setQuote(await api<Quote>("/api/promotions/quote", { method: "POST", csrfToken: session!.csrfToken, body: request })); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const pay = () => run(async () => {
    if (!data.checkout.simulated) await billing.save();
    const draft = await api<Campaign>("/api/promotions", { method: "POST", csrfToken: session!.csrfToken, body: request });
    await api<Campaign>(`/api/promotions/${encodeURIComponent(draft.id)}/checkout`, { method: "POST", csrfToken: session!.csrfToken });
    setQuote(null);
  }, data.checkout.simulated ? "Campaign saved. Simulate the payment below to send it for review." : "Your checkout is ready. Choose Open checkout below. The campaign goes to review once WooCommerce confirms the payment.");
  const payFromWallet = () => run(async () => {
    const draft = await api<Campaign>("/api/promotions", { method: "POST", csrfToken: session!.csrfToken, body: request });
    await api<Campaign>(`/api/promotions/${encodeURIComponent(draft.id)}/wallet`, { method: "POST", csrfToken: session!.csrfToken });
    setQuote(null); wallet.reload();
  }, "Paid from your wallet. Staff will review the campaign.");
  const payFromCredit = () => run(async () => {
    const draft = await api<Campaign>("/api/promotions", { method: "POST", csrfToken: session!.csrfToken, body: request });
    await api<Campaign>(`/api/promotions/${encodeURIComponent(draft.id)}/credit`, { method: "POST", csrfToken: session!.csrfToken });
    setQuote(null);
  }, "Paid from this month’s Promote credit. Staff will review the campaign.");
  const credit = data.planCredit ?? null;
  const creditCan = Boolean(credit && credit.grantedMinor > 0) && (terms.basePriceApproved || data.checkout.simulated);
  const walletCan = Boolean(wallet.data?.payPromotions) && (terms.basePriceApproved || data.checkout.simulated);
  const step = (campaign: Campaign, action: string, done: string) => run(() => api(`/api/promotions/${encodeURIComponent(campaign.id)}/${action}`, { method: "POST", csrfToken: session!.csrfToken }), done);

  return <div className="ct-page mb-page pr-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Promotions</span><h1>Promote a post</h1><p>Show a post to people exploring a subject or place. It appears, labelled Sponsored and never first, in Explore searches it matches, between Feed posts and in the Feed’s side column, and in people lists, to people in the country or town you choose.</p></div></header>
    <nav aria-label="Post tools" className="pr-links"><Link href="/plans/">Membership</Link><Link href="/promote/" aria-current="page">Promotions</Link><Link href="/account/">Account</Link></nav>
    {data.checkout.simulated && <p className="mb-test" role="note">Staging preview: campaign payments here are simulated and recorded on the server. No money moves, and production never offers this.</p>}
    {!terms.basePriceApproved && <p className="mb-test" role="note">The {terms.currency} impression price is a placeholder awaiting the owner’s approval. {data.checkout.simulated ? "Simulated campaigns can still be tried." : "Nothing can be bought until it is approved."}</p>}

    <section className="mb-card" aria-labelledby="pr-prices">
      <h2 id="pr-prices">Prices</h2>
      <p>You pay for what people actually see. Each impression is charged once, at its highest outcome within {terms.attributionHours} hours:</p>
      <div className="ct-table-scroll"><table className="pr-table">
        <thead><tr><th scope="col">Outcome</th><th scope="col">Total</th><th scope="col">Cost</th></tr></thead>
        <tbody>{priceTable(terms.baseImpressionMicros, terms.clickMultiplier, terms.enquiryMultiplier).map(row => <tr key={row.outcome}><td>{row.outcome}</td><td>{row.multiple === 1 ? "b" : row.multiple + "b"}</td><td>{formatMicros(terms.currency, row.micros)}</td></tr>)}</tbody>
      </table></div>
      <p className="pr-formula">You pay {formatMicros(terms.currency, terms.baseImpressionMicros)} each time your post is shown. A view that leads to a tap costs {terms.clickMultiplier} times that, and a view that leads to an enquiry costs {terms.enquiryMultiplier} times that in total.</p>
      <details><summary>What counts</summary>
        <p>An impression counts once the post is at least {terms.viewabilityPercent}% on screen for {terms.viewabilityMs / 1000} second{terms.viewabilityMs === 1000 ? "" : "s"} in an open tab, at most once a day for each person. Views by you, the creator, Matlao staff and curated accounts never count.</p>
        <p>A click is opening the post from its sponsored spot. An enquiry counts only when it goes to the beneficiary you choose, about the offering attached to the post.</p>
      </details>
    </section>

    <section className="mb-card" aria-labelledby="pr-new">
      <h2 id="pr-new">New campaign</h2>
      {credit && credit.grantedMinor > 0 && <p className="mb-fine">Your {credit.plan} plan includes {formatMinor(credit.currency, credit.grantedMinor)} of Promote credit each month. {formatMinor(credit.currency, credit.availableMinor)} is left until {creditEnds(credit)}. Unused credit does not carry over.</p>}
      {!data.canBuy ? <p className="ct-muted">{data.buyReason}</p> : !postId ? <div className="pr-empty"><p>You don’t have a public post to promote yet. Publish one, or open anyone’s public post and choose “Promote this post”. Others’ posts can be promoted only when their creator allows it.</p><div className="mb-actions"><Link className="ct-button" href="/studio/">Create a post</Link><Link className="ct-button ct-button-soft" href="/explore/">Explore posts</Link></div></div> : <form onSubmit={event => { event.preventDefault(); void review(); }}>
        <label className="ct-field">Post
          <select value={postId} onChange={event => setPostId(event.target.value)}>
            {!ownPost && postId && <option value={postId}>{options.data?.post ? `${options.data.post.title} · ${options.data.post.creator.displayName}` : "Selected post"}</option>}
            {data.posts.map(post => <option key={post.id} value={post.id}>{post.title} · {post.place}</option>)}
          </select>
          <small className="ap-hint">Your public posts, or any post opened with “Promote this post”. Products and services are never promoted.</small>
        </label>
        {options.data?.post && <p className="pr-post"><Link href={postPath(options.data.post.id)}>{options.data.post.title}</Link> · created by {options.data.post.creator.displayName}{options.data.post.own ? "" : ". The creator stays credited; you appear as “Promoted by”."}</p>}
        {options.data && !options.data.allowed && <p className="ct-error-text" role="alert">{options.data.reason}</p>}
        <div className="pr-row">
          <label className="ct-field">Audience country
            <select required value={country} onChange={event => { setCountry(event.target.value); setPlaceId(""); setPlaces([]); }}>
              {Object.entries(terms.countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label className="ct-field">Town or area (optional)
            <span className="pr-inline"><input value={placeQuery} placeholder="For example Osu" onChange={event => setPlaceQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void findPlaces(); } }} /><button type="button" className="ct-button ct-button-soft" onClick={() => void findPlaces()}>Find</button></span>
          </label>
        </div>
        {places.length > 0 && <label className="ct-field">Choose the area<select value={placeId} onChange={event => setPlaceId(event.target.value)}><option value="">The whole country</option>{places.map(place => <option key={place.id} value={place.id}>{place.parentName ? `${place.name} · ${place.parentName}` : place.name}</option>)}</select></label>}
        <small className="ap-hint">A town or area shows the post to people who explore that place.</small>
        <label className="ct-field">Total budget ({terms.currency})
          <input required inputMode="decimal" value={budget} onChange={event => setBudget(event.target.value)} aria-describedby="pr-budget-hint" />
          <small id="pr-budget-hint" className="ap-hint">From {formatMinor(terms.currency, terms.minimumBudgetMinor)} to {formatMinor(terms.currency, terms.maximumBudgetMinor)}, paid in advance. You are never charged more.</small>
        </label>
        <label className="ct-field">Enquiry beneficiary (optional)
          <select value={chosenBeneficiary} onChange={event => setBeneficiary(event.target.value)}>
            <option value="">No enquiry attribution</option>
            {options.data?.beneficiaries.map(b => <option key={b.offeringId} value={b.offeringId}>{b.displayName} · {b.offeringName}{b.own ? " (creator)" : ""}</option>)}
          </select>
          <small className="ap-hint">Only the creator or a provider whose offering is attached to this post. Enquiries to them count as outcomes.</small>
        </label>
        <fieldset className="ct-field pr-chips"><legend>Where it shows</legend><div>
          {[["search", "Explore results"], ["feed", "Feed"], ["people", "People lists"]].map(([key, label]) => <label key={key} className="pr-chip"><input type="checkbox" disabled={key === "people" && !ownPost} checked={placements.includes(key) && (key !== "people" || ownPost)} onChange={() => setPlacements(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])} /> {label}</label>)}
        </div><small className="ap-hint">It looks like the posts around it, with a “Sponsored” label, and never takes first place. People lists show your own card, so only your own posts run there.</small></fieldset>
        <TargetingFields value={targeting} onChange={setTargeting} />
        <label className="ct-field">Show to each person on at most<select value={weekly} onChange={event => setWeekly(event.target.value)}>{[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n === 7 ? "Every day (once a day)" : `${n} ${n === 1 ? "day" : "days"} a week`}</option>)}</select></label>
        {guarantee !== null && <div className="mb-model pr-guarantee">
          <strong>About {guarantee.toLocaleString("en-GB")} impressions or more in {terms.deliveryDays} days</strong>
          <p>This counts every impression at its highest outcome ({maxMult}b), so most campaigns reach more. Your whole budget is used for your post: if {terms.deliveryDays} days end with some of it left, we ask you to extend the campaign for another {terms.deliveryDays} days, as often as it takes. Payments are not refunded; if staff decline a campaign before it runs, the full amount goes to your Matlao wallet.</p>
          {!terms.requireMeasuredAudience && <p><strong>Best effort:</strong> Matlao is not yet checking audience size before accepting campaigns, so how fast the budget is used depends on how many people search.</p>}
        </div>}
        <button type="submit" className="ct-button" disabled={busy || !options.data?.allowed || minor === null}>{busy && !quote ? "Checking…" : "Review campaign"}</button>
      </form>}
      {quote && <div className="pr-review" aria-live="polite">
        <h3>Review</h3>
        <dl className="mb-rows">
          <div><dt>Post</dt><dd>{options.data?.post?.title}</dd></div>
          <div><dt>Audience</dt><dd>{places.find(p => p.id === placeId)?.name ?? terms.countries[country]}</dd></div>
          <div><dt>Budget</dt><dd>{minor !== null && formatMinor(terms.currency, minor)}</dd></div>
          <div><dt>Expected impressions, at least</dt><dd>{quote.guaranteedImpressions.toLocaleString("en-GB")}</dd></div>
          <div><dt>Enquiries count for</dt><dd>{options.data?.beneficiaries.find(b => b.offeringId === chosenBeneficiary)?.displayName ?? "No one"}</dd></div>
          {quote.audience.measured && <div><dt>People who explored here, last 7 days</dt><dd>{quote.audience.viewers.toLocaleString("en-GB")}</dd></div>}
        </dl>
        {quote.reach && <ReachSummary reach={quote.reach} perDayLabel="people a day see these pages and match your targeting" />}
        {!quote.audience.problem && creditCan && credit && minor !== null && <div className="pr-wallet">
          <button type="button" className="ct-button" disabled={busy || credit.availableMinor < minor} onClick={() => void payFromCredit()}>Use {formatMinor(credit.currency, minor)} of plan credit</button>
          <small className="mb-fine">{formatMinor(credit.currency, credit.availableMinor)} of this month’s {credit.plan} Promote credit left. It pays for Promote only and ends on {creditEnds(credit)}{credit.availableMinor < minor ? ". Lower the budget to use it" : ""}.</small>
        </div>}
        {!quote.audience.problem && walletCan && wallet.data && minor !== null && <div className="pr-wallet">
          <button type="button" className="ct-button" disabled={busy || wallet.data.balanceMinor < minor} onClick={() => void payFromWallet()}>Pay {formatMinor(terms.currency, minor)} from wallet</button>
          <small className="mb-fine">Wallet balance {formatMinor(wallet.data.currency, wallet.data.balanceMinor)}{wallet.data.balanceMinor < minor ? <> · <Link href="/wallet/">Top up your wallet</Link></> : null}</small>
        </div>}
        {quote.audience.problem ? <p className="ct-error-text" role="alert">{quote.audience.problem}</p>
          : quote.checkout.reason ? <p className="ct-muted">{quote.checkout.reason}</p>
          : <>{!quote.checkout.simulated && <BillingNameField billing={billing} disabled={busy} />}
            <button type="button" className={walletCan ? "ct-button ct-button-soft" : "ct-button"} disabled={busy || (!quote.checkout.simulated && !billing.valid)} onClick={() => void pay()}>{busy ? "Working…" : `Pay ${minor !== null ? formatMinor(terms.currency, minor) : ""}${quote.checkout.simulated ? " (simulated)" : " by card or mobile money"}`}</button>
            <small className="mb-fine">Staff review every campaign after payment. Delivery starts when it is approved. If staff decline it, the full amount goes to your Matlao wallet. Payments are not refunded as cash.</small></>}
      </div>}
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      {notice && <p className="mb-notice" role="status">{notice}</p>}
    </section>

    {data.canBuy && <SeveralAtOnce terms={terms} walletCan={walletCan} posts={data.posts} extra={options.data?.post && !options.data.post.own && options.data.allowed ? { id: options.data.post.id, title: `${options.data.post.title} · ${options.data.post.creator.displayName}` } : null}
      walletMinor={wallet.data?.balanceMinor ?? 0} csrfToken={session.csrfToken} billing={billing} done={() => { mine.reload(); wallet.reload(); }} />}

    {data.canBuy && <SponsorSpots csrfToken={session.csrfToken} reads={sponsorReads} posts={data.posts} walletMinor={wallet.data?.payPromotions ? wallet.data.balanceMinor : null} done={() => { wallet.reload(); }} />}

    <section className="mb-card" aria-labelledby="pr-campaigns">
      <h2 id="pr-campaigns">Your campaigns</h2>
      {!data.campaigns.length ? <p className="ct-muted">No campaigns yet.</p> : data.campaigns.map(c => <CampaignCard key={c.id} campaign={c} busy={busy} step={step} walletMinor={walletCan ? wallet.data?.balanceMinor ?? null : null} />)}
    </section>

    <section className="mb-card" aria-labelledby="pr-permission">
      <h2 id="pr-permission">Promotion of your posts by others</h2>
      <label className="ap-switch"><input type="checkbox" checked={data.allowOthers} disabled={busy || !data.canBuy} onChange={event => { const allowOthers = event.target.checked; void run(() => api("/api/promotions/permission", { method: "PUT", csrfToken: session.csrfToken, body: { allowOthers } }), allowOthers ? "Others may promote your posts." : "Others can no longer promote your posts."); }} /> Let others promote my posts</label>
      <p className="ct-muted">Off unless you turn it on. When it is on, other members can pay to show your public posts in matching searches, credited to you. When it is off, other members cannot start campaigns on your posts and their running campaigns stop showing. Your own campaigns are unaffected.</p>
    </section>
    <QuickQuestion placement="promote" />
  </div>;
}

function CampaignCard({ campaign: c, busy, step, walletMinor }: { campaign: Campaign; busy: boolean; step: (c: Campaign, action: string, done: string) => Promise<void>; walletMinor: number | null }) {
  const d = c.delivery;
  return <article className="pr-campaign">
    <div className="pr-campaign-head"><strong><Link href={postPath(c.post.id)}>{c.post.title}</Link></strong><span className="ct-admin-badge">{c.statusLabel}{c.simulated ? " · simulated" : ""}</span></div>
    <p className="ct-muted">{formatMinor(c.currency, c.budgetMinor)} · {c.place ? c.place.name : c.country} · about {c.guaranteedImpressions.toLocaleString("en-GB")}+ impressions{c.beneficiary ? ` · enquiries for ${c.beneficiary.displayName}` : ""}</p>
    <p>{STATUS_HELP[c.status] ?? ""}{c.endsAt && ["active", "ended"].includes(c.status) ? ` Delivery ${c.status === "active" ? "ends" : "ended"} ${date(c.endsAt)}.` : ""}{c.decisionReason ? ` Reason: ${c.decisionReason}` : ""}</p>
    {["active", "ended", "settled", "suspended"].includes(c.status) && <dl className="pr-stats">
      <div><dt>Impressions</dt><dd>{d.impressions.toLocaleString("en-GB")}</dd></div>
      <div><dt>Clicks</dt><dd>{d.clicks.toLocaleString("en-GB")}</dd></div>
      <div><dt>Enquiries</dt><dd>{d.enquiries.toLocaleString("en-GB")}</dd></div>
      <div><dt>Spent</dt><dd>{formatMicros(c.currency, d.spentMicros)}</dd></div>
      <div><dt>Reserved</dt><dd>{formatMicros(c.currency, d.reservedMicros)}</dd></div>
      <div><dt>Available</dt><dd>{formatMicros(c.currency, d.availableMicros)}</dd></div>
    </dl>}
    {c.settlement && <p className="mb-notice">{settlementText(c)}</p>}
    <div className="mb-actions">
      {c.status === "draft" && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "checkout", "Ready to pay.")}>Continue to payment</button>}
      {["draft", "awaiting_payment"].includes(c.status) && walletMinor !== null && walletMinor >= c.budgetMinor && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(c, "wallet", "Paid from your wallet. Staff will review the campaign.")}>Pay {formatMinor(c.currency, c.budgetMinor)} from wallet</button>}
      {c.status === "awaiting_payment" && c.simulated && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "simulate", "Simulated payment recorded. No money moved. Staff will review the campaign.")}>Simulate payment of {formatMinor(c.currency, c.budgetMinor)}</button>}
      {c.status === "awaiting_payment" && c.paymentUrl && <a className="ct-button" href={c.paymentUrl} target="_blank" rel="noopener">Open checkout</a>}
      {["draft", "awaiting_payment"].includes(c.status) && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(c, "cancel", "Campaign cancelled. Nothing was charged.")}>Cancel</button>}
      {c.canExtend && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(c, "extend", `Extended for ${c.deliveryDays} days at the same budget.`)}>Extend {c.deliveryDays} days to use the {formatMinor(c.currency, c.unspentMinor)} left</button>}
    </div>
  </article>;
}

/** Settlement line (M-099): no refund after delivery; a staff decline is the only refund. */
function settlementText(c: Campaign): string {
  const s = c.settlement!;
  if (s.refundReason === "declined") {
    if (s.refundStatus === "credited") return `Declined: ${formatMinor(c.currency, s.refundMinor ?? c.budgetMinor)} was added to your Matlao wallet, for plans and promotions.`;
    if (s.refundStatus === "none") return "Declined. Nothing was charged.";
    return `Declined: staff are checking the payment. ${s.refundStatus === "refunded" ? "Refund sent." : ""}`.trim();
  }
  const delivered = `${(s.deliveredImpressions ?? 0).toLocaleString("en-GB")} impressions delivered.`;
  if (s.refundReason === "suspended") return `${delivered} Staff stopped this campaign.`;
  if (s.refundStatus === "credited") return `${delivered} The post can no longer be promoted, so the unspent ${formatMinor(c.currency, s.refundMinor ?? 0)} went to your Matlao wallet.`;
  if (c.canExtend) return `${delivered} ${formatMinor(c.currency, c.unspentMinor)} of your budget is left. Extend the campaign to use it.`;
  return `${delivered} The whole budget was used.`;
}

type BundleQuote = { checkout: { reason: string | null; simulated: boolean }; currency: string; items: { postId: string; country: string; placeId?: string | null; place: { id: string; name: string } | null; budgetMinor: number; guaranteedImpressions: number; problem: string | null }[]; campaigns: number; totalMinor: number; walletMinor: number };
type Target = { country: string; placeId: string | null; label: string };

/** A post id from a pasted Matlao post link, or a bare id. */
export function postIdFrom(text: string): string | null {
  const value = text.trim();
  const fromLink = /[?&]id=([0-9a-f-]{36})/i.exec(value)?.[1];
  const id = fromLink ?? (/^[0-9a-f-]{36}$/i.test(value) ? value : null);
  return id ? id.toLowerCase() : null;
}

/**
 * Several posts in several places in one go (M-108), for any member: one campaign for each
 * post and place, each with the same budget and reviewed by staff as usual. Paid in advance
 * in one payment: from the wallet, or by card or mobile money in one checkout.
 */
function SeveralAtOnce({ terms, walletCan, posts, extra, walletMinor, csrfToken, billing, done }: {
  terms: Terms; walletCan: boolean; posts: { id: string; title: string; place: string }[]; extra: { id: string; title: string } | null; walletMinor: number; csrfToken: string;
  /** The page's own receipt name, so the page asks for it once (EA-041). */
  billing: ReturnType<typeof useBillingName>; done: () => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [added, setAdded] = useState<{ id: string; title: string }[]>([]);
  const [link, setLink] = useState("");
  const [targets, setTargets] = useState<Target[]>([{ country: "GH", placeId: null, label: terms.countries.GH ?? "GH" }]);
  const [country, setCountry] = useState("GH");
  const [placeQuery, setPlaceQuery] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [pick, setPick] = useState("");
  const [budget, setBudget] = useState(String(terms.minimumBudgetMinor / 100));
  const [quote, setQuote] = useState<BundleQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<{ bundleId: string; paymentUrl: string | null; simulated: boolean; total: string } | null>(null);
  useEffect(() => { setQuote(null); }, [chosen, targets, budget]);
  const options = [...(extra ? [extra] : []), ...added, ...posts.map(post => ({ id: post.id, title: `${post.title} · ${post.place}` }))]
    .filter((item, index, all) => all.findIndex(other => other.id === item.id) === index);
  const toggle = (id: string) => setChosen(list => list.includes(id) ? list.filter(item => item !== id) : [...list, id]);
  const addTarget = (target: Target) => setTargets(list => list.some(item => item.country === target.country && item.placeId === target.placeId) ? list : [...list, target]);
  const minor = budgetMinor(budget);
  const body = { postIds: chosen, targets: targets.map(({ country, placeId }) => ({ country, placeId })), budget };
  async function act(fn: () => Promise<void>) {
    setBusy(true); setIssue(""); setNotice("");
    try { await fn(); } catch (error) { setIssue(errorText(error)); } finally { setBusy(false); }
  }
  const addLink = () => act(async () => {
    const id = postIdFrom(link);
    if (!id) throw new Error("Paste a Matlao post link, for example one copied from a post’s Share button.");
    const found = await api<PostOptions>(`/api/promotions/posts/${encodeURIComponent(id)}`);
    if (!found.post) throw new Error(found.reason ?? "This post can’t be promoted.");
    if (!found.allowed) throw new Error(`“${found.post.title}” by ${found.post.creator.displayName}: ${found.reason ?? "this post can’t be promoted."}`);
    const title = `${found.post.title} · ${found.post.creator.displayName}`;
    setAdded(list => list.some(item => item.id === id) ? list : [...list, { id, title }]);
    setChosen(list => list.includes(id) ? list : [...list, id]);
    setLink("");
  });
  const findPlaces = () => act(async () => {
    if (placeQuery.trim().length < 2) return;
    const found = (await api<{ items: Place[] }>(`/api/places?q=${encodeURIComponent(placeQuery.trim())}&countryCode=${encodeURIComponent(country)}`)).items;
    setPlaces(found); setPick(found[0]?.id ?? "");
    if (!found.length) throw new Error(`No place in ${terms.countries[country] ?? country} matches “${placeQuery.trim()}”.`);
  });
  const review = () => act(async () => { setQuote(await api<BundleQuote>("/api/promotions/bundle/quote", { method: "POST", csrfToken, body })); });
  const pay = () => act(async () => {
    const paid = await api<{ campaigns: number; totalMinor: number; currency: string; walletMinor: number }>("/api/promotions/bundle/wallet", { method: "POST", csrfToken, body });
    setNotice(`Paid ${formatMinor(paid.currency, paid.totalMinor)} from your wallet for ${paid.campaigns} campaign${paid.campaigns === 1 ? "" : "s"}. Staff will review each one. Wallet left: ${formatMinor(paid.currency, paid.walletMinor)}.`);
    setQuote(null); setChosen([]); done();
  });
  const checkout = () => act(async () => {
    if (!quote?.checkout.simulated) await billing.save();
    const started = await api<{ bundleId: string; campaigns: number; totalMinor: number; currency: string; simulated: boolean; paymentUrl: string | null }>("/api/promotions/bundle/checkout", { method: "POST", csrfToken, body });
    setPending({ bundleId: started.bundleId, paymentUrl: started.paymentUrl, simulated: started.simulated, total: formatMinor(started.currency, started.totalMinor) });
    setNotice(started.simulated ? `${started.campaigns} campaigns saved. Simulate the payment below to send them for review.` : `Your checkout for ${started.campaigns} campaigns is ready. They go to review once WooCommerce confirms the payment.`);
    setQuote(null); setChosen([]); done();
  });
  const simulate = (bundleId: string) => act(async () => {
    await api(`/api/promotions/bundle/${encodeURIComponent(bundleId)}/simulate`, { method: "POST", csrfToken });
    setPending(null); setNotice("Simulated payment recorded (staging, no money moved). Staff will review each campaign."); done();
  });
  const titleOf = (id: string) => options.find(item => item.id === id)?.title ?? "Post";
  const problems = quote?.items.filter(item => item.problem) ?? [];
  return <section className="mb-card" id="several" aria-labelledby="pr-several">
    <h2 id="pr-several">Promote several at once</h2>
    <p>Promote several posts, yours or other members’ public posts, in several places at the same time. Each post and place becomes its own campaign with the budget below, and staff review each one. You pay for all of them in advance, in one payment{walletCan ? <>: from your wallet ({formatMinor(terms.currency, walletMinor)}) or by card or mobile money</> : " by card or mobile money"}.</p>
    <fieldset className="pr-several-posts"><legend>Posts</legend>
      {options.length ? options.map(item => <label key={item.id} className="ct-check"><input type="checkbox" checked={chosen.includes(item.id)} onChange={() => toggle(item.id)} /> {item.title}</label>) : <p className="ct-muted">No posts yet. Add one by link below.</p>}
      <span className="pr-inline"><input value={link} aria-label="Post link" placeholder="Paste a post link to add another member’s post" onChange={event => setLink(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void addLink(); } }} /><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void addLink()}>Add</button></span>
      <small className="ap-hint">Other members’ posts can be promoted only when their creator allows it. Open a post and choose “Promote this post”, or paste its link here.</small>
    </fieldset>
    <fieldset className="pr-several-places"><legend>Places</legend>
      <ul className="pr-chips">{targets.map(target => <li key={target.country + (target.placeId ?? "")}>{target.label}<button type="button" aria-label={"Remove " + target.label} onClick={() => setTargets(list => list.filter(item => item !== target))}>×</button></li>)}</ul>
      <div className="pr-row">
        <label className="ct-field">Country
          <select value={country} onChange={event => { setCountry(event.target.value); setPlaces([]); }}>{Object.entries(terms.countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>
        </label>
        <label className="ct-field">Town or area (optional)
          <span className="pr-inline"><input value={placeQuery} placeholder="For example Osu" onChange={event => setPlaceQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void findPlaces(); } }} /><button type="button" className="ct-button ct-button-soft" onClick={() => void findPlaces()}>Find</button></span>
        </label>
      </div>
      {places.length > 0 && <div className="pr-inline">
        <label className="ct-field">Matching places
          <select value={pick} onChange={event => setPick(event.target.value)}>{places.map(place => <option key={place.id} value={place.id}>{place.parentName ? `${place.name} · ${place.parentName}` : place.name}</option>)}</select>
        </label>
        <button type="button" className="ct-button ct-button-soft" onClick={() => { const place = places.find(item => item.id === (pick || places[0]?.id)); if (place) addTarget({ country, placeId: place.id, label: place.parentName ? `${place.name} · ${place.parentName}` : place.name }); }}>Add this place</button>
      </div>}
      <button type="button" className="ct-button ct-button-soft pr-whole" onClick={() => addTarget({ country, placeId: null, label: terms.countries[country] ?? country })}>Add the whole of {terms.countries[country] ?? country}</button>
    </fieldset>
    <label className="ct-field">Budget for each campaign ({terms.currency})
      <input inputMode="decimal" value={budget} onChange={event => setBudget(event.target.value)} />
      <small className="ap-hint">{chosen.length} post{chosen.length === 1 ? "" : "s"} × {targets.length} place{targets.length === 1 ? "" : "s"} = {chosen.length * targets.length} campaign{chosen.length * targets.length === 1 ? "" : "s"}{minor !== null ? `, ${formatMinor(terms.currency, minor * chosen.length * targets.length)} in all` : ""}. At most 10 posts, 5 places and 20 campaigns at once.</small>
    </label>
    <button type="button" className="ct-button" disabled={busy || !chosen.length || !targets.length || minor === null} onClick={() => void review()}>{busy && !quote ? "Checking…" : "Review campaigns"}</button>
    {quote && <div className="pr-review" aria-live="polite">
      <h3>Review</h3>
      <div className="ct-table-scroll"><table className="pr-table">
        <thead><tr><th scope="col">Post</th><th scope="col">Place</th><th scope="col">Expected impressions</th></tr></thead>
        <tbody>{quote.items.map(item => <tr key={item.postId + item.country + (item.place?.id ?? "")}><td>{titleOf(item.postId)}</td><td>{item.place?.name ?? targets.find(t => t.country === item.country && t.placeId === (item.placeId ?? null))?.label ?? terms.countries[item.country] ?? item.country}</td><td>{item.problem ? <span className="ct-error-text">{item.problem}</span> : "At least " + item.guaranteedImpressions.toLocaleString("en-GB")}</td></tr>)}</tbody>
      </table></div>
      {problems.length ? <p className="ct-error-text" role="alert">Remove the {problems.length === 1 ? "post or place" : "posts or places"} that can’t run, then review again. Nothing is paid until every campaign can run.</p>
        : <>
          {walletCan && <div className="pr-wallet">
            <button type="button" className="ct-button" disabled={busy || quote.walletMinor < quote.totalMinor} onClick={() => void pay()}>Pay {formatMinor(quote.currency, quote.totalMinor)} from wallet for {quote.campaigns} campaign{quote.campaigns === 1 ? "" : "s"}</button>
            <small className="mb-fine">Wallet balance {formatMinor(quote.currency, quote.walletMinor)}{quote.walletMinor < quote.totalMinor ? <> · <Link href="/wallet/">Top up</Link>, lower the budget or choose fewer</> : ""}.</small>
          </div>}
          {quote.checkout.reason ? <p className="ct-muted">{quote.checkout.reason}</p>
            : <>{!quote.checkout.simulated && <BillingNameField billing={billing} disabled={busy} />}<button type="button" className={walletCan ? "ct-button ct-button-soft" : "ct-button"} disabled={busy || (!quote.checkout.simulated && !billing.valid)} onClick={() => void checkout()}>Pay {formatMinor(quote.currency, quote.totalMinor)}{quote.checkout.simulated ? " (simulated)" : " by card or mobile money"}</button></>}
          <small className="mb-fine">Paid in advance, in one payment. Staff review each campaign after payment; if they decline one, its full amount goes to your Matlao wallet.</small>
        </>}
    </div>}
    {pending && <div className="pr-wallet">
      {pending.simulated ? <button type="button" className="ct-button" disabled={busy} onClick={() => void simulate(pending.bundleId)}>Simulate payment of {pending.total}</button>
        : pending.paymentUrl && <a className="ct-button" href={pending.paymentUrl} rel="noopener">Open checkout ({pending.total})</a>}
    </div>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {notice && <p className="mb-notice" role="status">{notice}</p>}
  </section>;
}
