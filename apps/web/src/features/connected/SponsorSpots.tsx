"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { formatMinor } from "./promotion-rules";

// Matlao Ads buyer tools (M-132): targeting shared with Promote, the real-traffic reach
// estimate, and booking a sponsor spot (Rankings, hub or category pages) for chosen days.
// The server prices, checks room and charges; this page only shows what it decides.

export const INTERESTS = ["Braids", "Natural", "Cuts", "Locs", "Silk press", "Colour", "Wigs", "Hair care"];
const DAYPARTS: { label: string; hours: number[] }[] = [
  { label: "Morning (6–12)", hours: [6, 7, 8, 9, 10, 11] },
  { label: "Afternoon (12–17)", hours: [12, 13, 14, 15, 16] },
  { label: "Evening (17–22)", hours: [17, 18, 19, 20, 21] },
  { label: "Night (22–6)", hours: [22, 23, 0, 1, 2, 3, 4, 5] },
];
export type Targeting = { interests: string[]; dayparts: string[] };
export const hoursOf = (dayparts: string[]) => DAYPARTS.filter(part => dayparts.includes(part.label)).flatMap(part => part.hours).sort((a, b) => a - b);

export type Reach = {
  basis: "measured" | "none"; measuredDays: number; visitorsPerDay: number; signedOutPercent: number; viewsPerDay: number; matchedViewsPerDay: number; interestMatchPercent: number;
  estimated?: boolean; fallbackDailyViews?: number | null; dailyViews?: number; forecastImpressions?: number; deliveryDays?: number;
};

function toggle(list: string[], value: string) { return list.includes(value) ? list.filter(item => item !== value) : [...list, value]; }

/** Interests and hours of the day, the targeting Promote campaigns and sponsorships share. */
export function TargetingFields({ value, onChange, disabled }: { value: Targeting; onChange: (next: Targeting) => void; disabled?: boolean }) {
  return <>
    <fieldset className="ct-field pr-chips"><legend>Interests (optional)</legend>
      <div>{INTERESTS.map(name => <label key={name} className="pr-chip"><input type="checkbox" disabled={disabled} checked={value.interests.includes(name)} onChange={() => onChange({ ...value, interests: toggle(value.interests, name) })} /> {name}</label>)}</div>
      <small className="ap-hint">People who opened or saved posts in these styles recently, and everyone on a page about them. Leave empty to reach everyone.</small>
    </fieldset>
    <fieldset className="ct-field pr-chips"><legend>Time of day, Ghana time (optional)</legend>
      <div>{DAYPARTS.map(part => <label key={part.label} className="pr-chip"><input type="checkbox" disabled={disabled} checked={value.dayparts.includes(part.label)} onChange={() => onChange({ ...value, dayparts: toggle(value.dayparts, part.label) })} /> {part.label}</label>)}</div>
      <small className="ap-hint">Leave empty to show all day.</small>
    </fieldset>
  </>;
}

/** What real traffic says, in plain words: people a day, how many are signed out, and how many days it rests on. */
export function ReachSummary({ reach, perDayLabel = "views a day that match" }: { reach: Reach; perDayLabel?: string }) {
  if (reach.basis !== "measured" || reach.viewsPerDay === 0) return <p className="ct-muted">No visits have been measured here yet{reach.fallbackDailyViews ? `, so this uses the starting estimate of ${reach.fallbackDailyViews.toLocaleString("en-GB")} views a day` : ""}. Estimates switch to real traffic as soon as people open these pages.</p>;
  return <p className="pr-reach">
    About <strong>{reach.visitorsPerDay.toLocaleString("en-GB")} people a day</strong> open these pages ({reach.signedOutPercent}% of them signed out), from the last {reach.measuredDays} {reach.measuredDays === 1 ? "day" : "days"} of real visits.
    {" "}<strong>{(reach.dailyViews ?? reach.matchedViewsPerDay).toLocaleString("en-GB")}</strong> {perDayLabel}{reach.interestMatchPercent < 100 ? ` (about ${reach.interestMatchPercent}% of people match the interests)` : ""}.
  </p>;
}

type Spot = { key: string; page: string; label: string; maxSponsors: number; floorMicros: number; biddingEnabled: boolean };
type Catalogue = {
  enabled: boolean; currency: string; countries: Record<string, string>; spots: Spot[]; exclusivePercent: number; coSponsorPercent: number; minDays: number; maxDays: number;
  defaultFrequencyCap: number; minimumBudgetMinor: number; checkout: { reason: string | null; simulated: boolean };
};
type DayLine = { day: string; season: string | null; soldPercent: number; rateMicros: number; forecastViews: number; priceMinor: number; problem: string | null };
type Quote = { spot: { label: string }; days: DayLine[]; forecastViews: number; priceMinor: number; perThousandMinor: number; problems: string[]; reach: Reach; currency: string; checkout: { reason: string | null; simulated: boolean } };
type Sponsorship = {
  id: string; status: string; statusLabel: string; simulated: boolean; spot: { label: string }; sponsorName: string; firstDay: string; lastDay: string; days: string[];
  mode: string; pricing: string; forecastViews: number; priceMinor: number; currency: string; decisionReason: string | null; creditedMinor: number | null; extensionsUsed: number;
  delivery: { views: number; clicks: number; people: number; spentMicros: number };
};
const MODES: Record<string, string> = { co: "Co-sponsor (up to 3 names)", exclusive: "Exclusive (the only sponsor)", sov: "Share of views" };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const isoDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** "Sponsor a page": book a Presented-by band for chosen days, paid from the wallet before review. */
/**
 * The reads behind SponsorSpots. Promote calls this at the top of the page so they start with
 * its own reads instead of after them (M-111, EA-041). Pass null as the scope until signed in.
 */
export function useSponsorSpotsData(scope: string | null) {
  const catalogue = useResource<Catalogue>("/api/ads/catalogue");
  const mine = useResource<{ sponsorships: Sponsorship[] }>(scope ? "/api/ads/sponsorships" : null, scope ?? "guest");
  return { catalogue, mine };
}

export function SponsorSpots({ csrfToken, reads, posts, walletMinor, done }: { csrfToken: string; reads: ReturnType<typeof useSponsorSpotsData>; posts: { id: string; title: string }[]; walletMinor: number | null; done: () => void }) {
  const { catalogue, mine } = reads;
  const [spotKey, setSpotKey] = useState("");
  const [start, setStart] = useState(isoDay(1));
  const [end, setEnd] = useState(isoDay(7));
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [mode, setMode] = useState("co");
  const [share, setShare] = useState("50");
  const [pricing, setPricing] = useState("guaranteed");
  const [bid, setBid] = useState("");
  const [budget, setBudget] = useState("");
  const [country, setCountry] = useState("GH");
  const [tab, setTab] = useState("everyone");
  const [targeting, setTargeting] = useState<Targeting>({ interests: [], dayparts: [] });
  const [cap, setCap] = useState("");
  const [sponsorName, setSponsorName] = useState("");
  const [headline, setHeadline] = useState("");
  const [linkPostId, setLinkPostId] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const data = catalogue.data;
  const spot = data?.spots.find(item => item.key === spotKey) ?? data?.spots[0];
  useEffect(() => { setQuote(null); }, [spotKey, start, end, weekdays, mode, share, pricing, bid, budget, country, tab, targeting, cap, sponsorName, headline, linkPostId]);
  if (!data || !data.enabled || !spot) return null;
  const body = {
    spotKey: spot.key, start, end, weekdays, mode: pricing === "best_effort" ? "co" : mode, sharePercent: Number(share), pricing, bidPerThousand: bid, budget, country,
    tab: spot.page === "rankings" ? tab : "everyone", interests: targeting.interests, hours: hoursOf(targeting.dayparts),
    frequencyCap: cap ? Number(cap) : undefined, sponsorName: sponsorName || undefined, headline, linkPostId: linkPostId || null,
  };
  async function act(fn: () => Promise<void>, message = "") {
    setBusy(true); setIssue(""); setNotice("");
    try { await fn(); if (message) setNotice(message); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const review = () => act(async () => { setQuote(await api<Quote>("/api/ads/sponsorships/quote", { method: "POST", csrfToken, body })); });
  const book = () => act(async () => { await api("/api/ads/sponsorships", { method: "POST", csrfToken, body }); setQuote(null); mine.reload(); done(); }, "Booked and paid from your wallet. Staff will review it before it shows.");
  const cancel = (id: string) => act(async () => { await api(`/api/ads/sponsorships/${encodeURIComponent(id)}/cancel`, { method: "POST", csrfToken }); mine.reload(); done(); }, "Cancelled. The full amount is back in your wallet.");
  const shown = quote?.days.slice(0, 7) ?? [];
  return <section className="mb-card" id="sponsor" aria-labelledby="pr-sponsor">
    <h2 id="pr-sponsor">Sponsor a page</h2>
    <p>Put your name on the Rankings page, a hub or a style category for the days you choose, as “Presented by”. Sponsors sit beside lists, never in them, and no payment changes any ranking. <Link className="ct-text-link" href="/help/rankings/">How Rankings work</Link></p>
    <div className="pr-row">
      <label className="ct-field">Page<select value={spot.key} onChange={event => setSpotKey(event.target.value)}>{data.spots.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
      <label className="ct-field">Audience country<select value={country} onChange={event => setCountry(event.target.value)}>{Object.entries(data.countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
    </div>
    <div className="pr-row">
      <label className="ct-field">First day<input type="date" value={start} min={isoDay(0)} onChange={event => setStart(event.target.value)} /></label>
      <label className="ct-field">Last day<input type="date" value={end} min={start} onChange={event => setEnd(event.target.value)} /></label>
    </div>
    <fieldset className="ct-field pr-chips"><legend>Only on these weekdays (optional)</legend>
      <div>{WEEKDAYS.map((name, index) => <label key={name} className="pr-chip"><input type="checkbox" checked={weekdays.includes(index)} onChange={() => setWeekdays(current => current.includes(index) ? current.filter(d => d !== index) : [...current, index])} /> {name}</label>)}</div>
    </fieldset>
    {spot.biddingEnabled && <fieldset className="ct-field pr-chips"><legend>How to buy</legend><div>
      <label className="pr-chip"><input type="radio" name="pricing" checked={pricing === "guaranteed"} onChange={() => setPricing("guaranteed")} /> Fixed price, views reserved</label>
      <label className="pr-chip"><input type="radio" name="pricing" checked={pricing === "best_effort"} onChange={() => setPricing("best_effort")} /> Bid per 1,000 views</label>
    </div><small className="ap-hint">Bids compete for room the fixed-price sponsors leave. You pay just above the next bid, never more than yours.</small></fieldset>}
    {pricing === "guaranteed" ? <div className="pr-row">
      <label className="ct-field">Kind<select value={mode} onChange={event => setMode(event.target.value)}>{Object.entries(MODES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <small className="ap-hint">Exclusive costs {data.exclusivePercent}% of the page rate; each co-sponsor pays {data.coSponsorPercent}%.</small></label>
      {mode === "sov" && <label className="ct-field">Share of views (%)<input inputMode="numeric" value={share} onChange={event => setShare(event.target.value)} /></label>}
    </div> : <div className="pr-row">
      <label className="ct-field">Your bid ({data.currency} per 1,000 views)<input inputMode="decimal" value={bid} onChange={event => setBid(event.target.value)} /></label>
      <label className="ct-field">Budget ({data.currency})<input inputMode="decimal" value={budget} onChange={event => setBudget(event.target.value)} /></label>
    </div>}
    {spot.page === "rankings" && <label className="ct-field">Rankings tab<select value={tab} onChange={event => setTab(event.target.value)}><option value="everyone">Every tab</option><option value="female">Women</option><option value="male">Men</option></select></label>}
    <TargetingFields value={targeting} onChange={setTargeting} />
    <div className="pr-row">
      <label className="ct-field">Times a person a day (most)<input inputMode="numeric" placeholder={String(data.defaultFrequencyCap)} value={cap} onChange={event => setCap(event.target.value)} /></label>
      <label className="ct-field">Sponsor name<input maxLength={60} value={sponsorName} placeholder="Your account name" onChange={event => setSponsorName(event.target.value)} /></label>
    </div>
    <label className="ct-field">Line under the name (optional)<input maxLength={90} value={headline} onChange={event => setHeadline(event.target.value)} /></label>
    <label className="ct-field">Link to<select value={linkPostId} onChange={event => setLinkPostId(event.target.value)}><option value="">Your profile</option>{posts.map(post => <option key={post.id} value={post.id}>{post.title}</option>)}</select>
      <small className="ap-hint">Sponsor links stay inside Matlao: your profile or one of your public posts.</small></label>
    <button type="button" className="ct-button" disabled={busy} onClick={() => void review()}>{busy && !quote ? "Checking…" : "See price and reach"}</button>
    {quote && <div className="pr-review" aria-live="polite">
      <h3>{quote.spot.label}: {quote.days.length} {quote.days.length === 1 ? "day" : "days"}</h3>
      <ReachSummary reach={quote.reach} perDayLabel="sponsor views a day expected for this booking" />
      <div className="ct-table-scroll"><table className="pr-table">
        <thead><tr><th scope="col">Day</th><th scope="col">Views</th><th scope="col">Per 1,000</th><th scope="col">Sold</th><th scope="col">Note</th></tr></thead>
        <tbody>{shown.map(line => <tr key={line.day}><td>{line.day}</td><td>{line.forecastViews.toLocaleString("en-GB")}</td><td>{formatMinor(quote.currency, Math.ceil(line.rateMicros * 1000 / 10_000))}</td><td>{line.soldPercent}%</td><td>{line.problem ? <span className="ct-error-text">{line.problem}</span> : line.season ?? ""}</td></tr>)}</tbody>
      </table></div>
      {quote.days.length > shown.length && <p className="ct-muted">And {quote.days.length - shown.length} more days.</p>}
      <dl className="mb-rows">
        <div><dt>{pricing === "guaranteed" ? "Views reserved" : "Views your budget can buy, about"}</dt><dd>{quote.forecastViews.toLocaleString("en-GB")}</dd></div>
        <div><dt>Price, paid now</dt><dd>{formatMinor(quote.currency, quote.priceMinor)}</dd></div>
      </dl>
      {pricing === "guaranteed" && <p className="mb-fine">If fewer views than reserved are delivered, the run is extended at no cost. Payments are not refunded as cash; if staff decline it, the full amount goes back to your wallet.</p>}
      {quote.problems.length ? <p className="ct-error-text" role="alert">Some days are not available. Change the dates or the kind of booking.</p>
        : quote.checkout.reason ? <p className="ct-muted">{quote.checkout.reason}</p>
        : <div className="pr-wallet">
          <button type="button" className="ct-button" disabled={busy || (walletMinor !== null && walletMinor < quote.priceMinor)} onClick={() => void book()}>Book and pay {formatMinor(quote.currency, quote.priceMinor)} from wallet{quote.checkout.simulated ? " (simulated)" : ""}</button>
          {walletMinor !== null && <small className="mb-fine">Wallet balance {formatMinor(quote.currency, walletMinor)}{walletMinor < quote.priceMinor ? <> · <Link href="/wallet/">Top up your wallet</Link></> : null}</small>}
        </div>}
    </div>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {notice && <p className="mb-notice" role="status">{notice}</p>}
    {!!mine.data?.sponsorships.length && <>
      <h3>Your sponsorships</h3>
      <ul className="pr-sponsorships">{mine.data.sponsorships.map(item => <li key={item.id} className="mb-model">
        <strong>{item.spot.label} · {item.statusLabel}{item.simulated ? " (simulated)" : ""}</strong>
        <p>{item.firstDay === item.lastDay ? item.firstDay : `${item.firstDay} to ${item.lastDay}`} ({item.days.length} {item.days.length === 1 ? "day" : "days"}) · {MODES[item.mode] ?? item.mode}{item.pricing === "best_effort" ? " · bid" : ""} · {formatMinor(item.currency, item.priceMinor)}</p>
        <p>{item.delivery.views.toLocaleString("en-GB")} of {item.forecastViews.toLocaleString("en-GB")} views · {item.delivery.people.toLocaleString("en-GB")} people · {item.delivery.clicks.toLocaleString("en-GB")} clicks{item.extensionsUsed ? ` · extended ${item.extensionsUsed}×` : ""}{item.creditedMinor ? ` · ${formatMinor(item.currency, item.creditedMinor)} back to wallet` : ""}</p>
        {item.decisionReason && <p className="ct-muted">Staff: {item.decisionReason}</p>}
        {item.status === "in_review" && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void cancel(item.id)}>Cancel and refund to wallet</button>}
      </li>)}</ul>
    </>}
  </section>;
}
