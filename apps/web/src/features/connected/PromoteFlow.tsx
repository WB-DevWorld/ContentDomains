"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, errorText } from "./api";
import { BillingNameField, useBillingName } from "./BillingName";
import type { Post } from "./contracts";
import { PROMOTE_STEPS, clearProgress, isPaused, isUnpaid, likelyViews, promoteHref, promoteStep, quietNote, readProgress, saveProgress, shortMoney, viewRange, viewsText, type PromoteChoices, type PromoteProgress } from "./promote-plan";
import { AddMoney, BackLink, BudgetChoice, PayRules, PayingNotice, PlaceSearch, PostPicture, budgetReady, creditEnds, pictureOf, type Campaign, type Mine, type PostOptions, type WalletBrief } from "./promote-shared";
import { formatMinor } from "./promotion-rules";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Loading } from "./Shell";
import { ReachSummary, TargetingFields, hoursOf, type Reach } from "./SponsorSpots";
import { viewerScope } from "./social-scope";

// The three steps of promoting one post (M-148). Each asks one question; everything a member
// rarely changes waits under "More options" with a sensible choice already made.
type Quote = { reach?: Reach; guaranteedImpressions: number; maxMultiple: number; audience: { problem: string | null }; checkout: { reason: string | null; simulated: boolean } };
type PayWith = "credit" | "wallet" | "card";
const STEP_NAME = { who: "Audience", budget: "Budget", pay: "Pay" } as const;
const PLACEMENTS = [["search", "Explore results"], ["feed", "Feed"], ["people", "People lists"]] as const;
const fresh = (postId: string, mine: Mine): PromoteChoices => ({
  postId, country: mine.terms.countries.GH ? "GH" : Object.keys(mine.terms.countries)[0] ?? "GH", place: null, budget: String(mine.terms.minimumBudgetMinor / 100),
  countFor: null, interests: [], dayparts: [], placements: ["search", "feed"], weekly: 7,
});

type Read<T> = { data: T | null; loading: boolean; error: string; reload: () => void };

export default function PromoteFlow({ postId, mine, reloadMine, options, wallet, picture }: { postId: string; mine: Mine; reloadMine: () => void; options: Read<PostOptions>; wallet: Read<WalletBrief>; picture: string | null }) {
  const { session } = useSession();
  const scope = viewerScope(session);
  const owner = session!.account.id;
  const router = useRouter();
  const step = promoteStep(useSearchParams().get("step"));
  const own = mine.posts.some(post => post.id === postId);
  const other = useResource<Post>(own ? null : "/api/posts/" + encodeURIComponent(postId), scope);
  const [progress, setProgress] = useState<PromoteProgress>(() => {
    const saved = readProgress(owner);
    return saved && saved.choices.postId === postId && mine.terms.countries[saved.choices.country] ? saved : { owner, at: Date.now(), choices: fresh(postId, mine), draft: null };
  });
  const choices = progress.choices;
  const change = (next: Partial<PromoteChoices>) => setProgress(current => {
    const updated = { ...current, at: Date.now(), choices: { ...current.choices, ...next } };
    saveProgress(updated);
    return updated;
  });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const terms = mine.terms;
  const post = options.data?.post;
  const title = post?.title ?? mine.posts.find(item => item.id === postId)?.title ?? "Your post";
  const image = picture ?? pictureOf(other.data);
  const beneficiary = choices.countFor ?? options.data?.defaultBeneficiary ?? "";
  const maxMultiple = beneficiary ? terms.enquiryMultiplier : terms.clickMultiplier;
  const minor = budgetReady(terms, choices.budget);
  const placements = choices.placements.filter(item => item !== "people" || own);
  const request = {
    postId, country: choices.country, placeId: choices.place?.id ?? null, budget: choices.budget.trim(), beneficiaryOfferingId: beneficiary || null,
    placements: placements.length ? placements : ["search"], interests: choices.interests, hours: hoursOf(choices.dayparts), frequencyCap: choices.weekly,
  };
  // Names the exact choices an unpaid promotion was made for. The service that counts by default
  // follows from the services on the post, so those stand in for it.
  const draftKey = JSON.stringify({ ...request, beneficiaryOfferingId: undefined, countFor: choices.countFor, services: options.data?.beneficiaries.map(item => item.offeringId) });
  // Every choice that differs from the usual ones is said again before paying (M-148).
  const counted = options.data?.beneficiaries.find(item => item.offeringId === beneficiary);
  const extras: [string, string][] = [
    ...(choices.interests.length ? [["Only people into", choices.interests.join(", ")] as [string, string]] : []),
    ...(choices.dayparts.length ? [["Time of day", choices.dayparts.join(", ")] as [string, string]] : []),
    ...([...request.placements].sort().join() !== "feed,search" ? [["Shows in", PLACEMENTS.filter(([key]) => request.placements.includes(key)).map(([, label]) => label).join(", ")] as [string, string]] : []),
    ...(choices.weekly !== 7 ? [["Each person sees it", `On ${choices.weekly} ${choices.weekly === 1 ? "day" : "days"} a week at most`] as [string, string]] : []),
    ...(counted ? [["Counts enquiries about", counted.offeringName] as [string, string]] : []),
  ];
  const audience = choices.place?.name ?? `Everyone in ${terms.countries[choices.country]}`;
  const go = (to: typeof step) => router.push(promoteHref(postId, to), { scroll: false });
  const at = PROMOTE_STEPS.indexOf(step);
  const back = at === 0 ? <BackLink href="/promote/">All posts</BackLink> : <BackLink href={promoteHref(postId, PROMOTE_STEPS[at - 1])}>Back</BackLink>;

  if (options.data && !options.data.allowed) return <div className="ct-page prm-page prm-flow">
    <BackLink href="/promote/">Promote</BackLink>
    <h1>This post can’t be promoted</h1>
    <p role="alert">{options.data.reason}</p>
    <Link className="ct-button" href="/promote/">Choose another post</Link>
  </div>;

  return <div className="ct-page prm-page prm-flow">
    <div className="prm-flow-top">{back}<span className="prm-count">Step {at + 1} of {PROMOTE_STEPS.length}</span></div>
    <ol className="prm-progress" aria-label="Steps">{PROMOTE_STEPS.map((name, index) => <li key={name} className={index <= at ? "is-on" : undefined} aria-current={name === step ? "step" : undefined}>{STEP_NAME[name]}</li>)}</ol>
    <PayingNotice mine={mine} />
    <div className="prm-columns">
      <div className="prm-step">
        <h1 ref={heading} tabIndex={-1}>{step === "who" ? "Who should see it?" : step === "budget" ? "How much do you want to spend?" : "Check and pay"}</h1>
        {options.error && <p className="ct-error-text" role="alert">{options.error} <button type="button" className="ct-text-button" onClick={options.reload}>Try again</button></p>}
        {step === "who" && <form onSubmit={event => { event.preventDefault(); go("budget"); }}>
          <WhoStep choices={choices} change={change} mine={mine} own={own} options={options.data} beneficiary={beneficiary} />
        </form>}
        {step === "budget" && <form onSubmit={event => { event.preventDefault(); if (minor !== null) go("pay"); }}>
          <BudgetChoice terms={terms} value={choices.budget} onChange={budget => change({ budget })} maxMultiple={maxMultiple} legend="Budget" />
          <p className="prm-fine">Runs for {terms.deliveryDays} days. You pay once, and never more than you choose.</p>
          <button type="submit" className="ct-button prm-main" disabled={minor === null || !options.data}>Next</button>
          <details className="prm-details"><summary>Why is it a range?</summary><p>A view costs little. When someone opens your post{beneficiary ? " or sends an enquiry" : ""}, that costs more, so the budget buys fewer views but more interest. <Link href="/promote/how-it-works/">See the prices</Link></p></details>
        </form>}
        {step === "pay" && (options.data ? minor === null ? <><p>Choose a budget first.</p><button type="button" className="ct-button" onClick={() => go("budget")}>Choose a budget</button></>
          : <PayStep key={JSON.stringify(request)} mine={mine} wallet={wallet} request={request} draftKey={draftKey} minor={minor} audience={audience} title={title} views={viewsText(minor, terms.baseImpressionMicros, maxMultiple)}
            range={viewRange(minor, terms.baseImpressionMicros, maxMultiple)} extras={extras} reloadMine={reloadMine} progress={progress} setProgress={setProgress} go={go} wholeCountry={choices.place ? () => { change({ place: null }); heading.current?.focus(); } : null} countryName={terms.countries[choices.country] ?? ""} />
          : !options.error && <Loading text="Getting your summary ready…" />)}
      </div>
      <aside className="prm-preview" aria-label="Your post">
        <PostPicture url={image} />
        <div><small>Sponsored</small><strong>{title}</strong>{post && !post.own && <span>By {post.creator.displayName}. They stay credited, and you show as “Promoted by”.</span>}</div>
      </aside>
    </div>
  </div>;
}

function WhoStep({ choices, change, mine, own, options, beneficiary }: { choices: PromoteChoices; change: (next: Partial<PromoteChoices>) => void; mine: Mine; own: boolean; options: PostOptions | null; beneficiary: string }) {
  const [area, setArea] = useState(Boolean(choices.place));
  // Picking or changing the area replaces the control just used, so the focus follows it.
  const [moved, setMoved] = useState(false);
  const { countries } = mine.terms;
  const countryName = countries[choices.country] ?? choices.country;
  const changed = [choices.interests.length > 0, choices.dayparts.length > 0, choices.weekly !== 7, choices.countFor !== null, [...choices.placements].sort().join() !== "feed,search"].filter(Boolean).length;
  return <>
    <fieldset className="prm-options"><legend className="sf-sr">Audience</legend>
      <label className="prm-option"><input type="radio" name="prm-who" checked={!area} onChange={() => { setArea(false); change({ place: null }); }} /><span><strong>Everyone in {countryName}</strong><small>Reaches the most people</small></span></label>
      <label className="prm-option"><input type="radio" name="prm-who" checked={area} onChange={() => setArea(true)} /><span><strong>One town or area</strong><small>Only people looking at posts from there</small></span></label>
    </fieldset>
    {area && (choices.place ? <p className="prm-chosen"><span><strong>{choices.place.name}</strong></span><button type="button" className="ct-text-button" autoFocus={moved} onClick={() => { setMoved(true); change({ place: null }); }}>Change<span className="sf-sr"> area</span></button></p>
      : <PlaceSearch country={choices.country} countryName={countryName} focus={moved} onPick={place => { setMoved(true); change({ place }); }} />)}
    <details className="prm-details"><summary>More options{changed ? ` (${changed} changed)` : ""}</summary>
      {Object.keys(countries).length > 1 && <label className="ct-field">Country<select value={choices.country} onChange={event => change({ country: event.target.value, place: null })}>{Object.entries(countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>}
      <TargetingFields value={{ interests: choices.interests, dayparts: choices.dayparts }} onChange={next => change(next)} />
      <fieldset className="ct-field pr-chips"><legend>Where it shows</legend>
        <div>{PLACEMENTS.filter(([key]) => key !== "people" || own).map(([key, label]) => <label key={key} className="pr-chip"><input type="checkbox" checked={choices.placements.includes(key)} disabled={choices.placements.length === 1 && choices.placements[0] === key}
          onChange={() => change({ placements: choices.placements.includes(key) ? choices.placements.filter(item => item !== key) : [...choices.placements, key] })} /> {label}</label>)}</div>
      </fieldset>
      <label className="ct-field">Show it to the same person<select value={choices.weekly} onChange={event => change({ weekly: Number(event.target.value) })}>{[7, 6, 5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n === 7 ? "Once a day at most" : `On ${n} ${n === 1 ? "day" : "days"} a week at most`}</option>)}</select></label>
      {Boolean(options?.beneficiaries.length) && <label className="ct-field">Count enquiries about<select value={beneficiary} onChange={event => change({ countFor: event.target.value })}>
        <option value="">Nothing</option>{options!.beneficiaries.map(b => <option key={b.offeringId} value={b.offeringId}>{b.offeringName} · {b.displayName}</option>)}</select>
        <small className="ap-hint">An enquiry about it counts as a result, and costs more than a view.</small></label>}
    </details>
    <button type="submit" className="ct-button prm-main" disabled={area && !choices.place}>Next</button>
  </>;
}

function PayStep({ mine, reloadMine, wallet, request, draftKey, minor, audience, extras, title, views, range, progress, setProgress, go, wholeCountry, countryName }: {
  mine: Mine; reloadMine: () => void; wallet: Read<WalletBrief>; extras: [string, string][]; request: Record<string, unknown>; draftKey: string; minor: number; audience: string; title: string; views: string; range: { least: number; most: number };
  progress: PromoteProgress; setProgress: (next: PromoteProgress) => void; go: (step: "who" | "budget") => void; wholeCountry: (() => void) | null; countryName: string;
}) {
  const { session } = useSession();
  const csrfToken = session!.csrfToken;
  const router = useRouter();
  const { terms, planCredit: credit } = mine;
  const [quote, setQuote] = useState<Quote | null>(null);
  const [issue, setIssue] = useState("");
  // Kept apart from errors, which a fresh quote clears.
  const [repricedNote, setRepricedNote] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<PayWith | null>(null);
  const [busy, setBusy] = useState(false);
  // One press, one payment: a second tap before the page redraws finds this already set.
  const working = useRef(false);
  const key = JSON.stringify(request);
  // Kept from here on, so adding money to the wallet can come straight back to this step.
  useEffect(() => { saveProgress(progress); }, [progress]);
  useEffect(() => {
    const controller = new AbortController();
    setIssue("");
    api<Quote>("/api/promotions/quote", { method: "POST", csrfToken, body: JSON.parse(key), signal: controller.signal })
      .then(setQuote).catch(error => { if (!controller.signal.aborted) setIssue(errorText(error)); });
    return () => controller.abort();
  }, [key, csrfToken, attempt]);

  const done = (id: string) => { clearProgress(); router.replace("/promote/results/?new=" + encodeURIComponent(id)); };

  /** The unpaid promotion for exactly these choices: made once, then reused by every try. Null when an earlier try turns out to be paid. */
  async function draftId(): Promise<string | null> {
    if (progress.draft?.key === draftKey) return progress.draft.id;
    const old = progress.draft;
    // The answer to an earlier try may have been lost, so it is read before anything new can be paid.
    if (old) {
      const before = await api<Campaign>(`/api/promotions/${encodeURIComponent(old.id)}`).catch(error => { if (error instanceof ApiError && error.status === 404) return null; throw error; });
      if (before && before.status !== "draft" && before.status !== "cancelled") { done(old.id); return null; }
    }
    const made = await api<Campaign>("/api/promotions", { method: "POST", csrfToken, body: request });
    const next = { ...progress, at: Date.now(), draft: { id: made.id, key: draftKey } };
    saveProgress(next); setProgress(next);
    // The earlier try with other choices was not paid for: tidy it away.
    if (old) void api(`/api/promotions/${encodeURIComponent(old.id)}/cancel`, { method: "POST", csrfToken }).catch(() => undefined);
    return made.id;
  }

  async function pay(method: PayWith, before?: () => Promise<void>) {
    if (working.current) return;
    working.current = true; setBusy(true); setIssue(""); setRepricedNote(false);
    const act = (id: string, action: string) => api<Campaign>(`/api/promotions/${encodeURIComponent(id)}/${action}`, { method: "POST", csrfToken });
    let id = "";
    try {
      await before?.();
      const found = await draftId();
      if (!found) return;
      id = found;
      if (method === "card") {
        const opened = await act(id, "checkout");
        if (opened.simulated) await act(id, "simulate");
      } else await act(id, method);
      done(id);
    } catch (error) {
      // The answer may have been lost after the payment went through, so ask before saying it failed.
      const now = id ? await api<Campaign>(`/api/promotions/${encodeURIComponent(id)}`).catch(() => null) : null;
      if (now && (!isUnpaid(now.status) && now.status !== "cancelled" || now.status === "awaiting_payment")) { done(id); return; }
      const repriced = now?.status === "draft" && error instanceof ApiError && error.status === 409 && /prices changed/i.test(error.message);
      if (repriced) { void api(`/api/promotions/${encodeURIComponent(id)}/cancel`, { method: "POST", csrfToken }).catch(() => undefined); reloadMine(); setAttempt(n => n + 1); setRepricedNote(true); }
      if (repriced || now?.status === "cancelled") { const next = { ...progress, draft: null }; saveProgress(next); setProgress(next); }
      wallet.reload();
      if (!repriced) setIssue(id && !now && error instanceof ApiError && (error.status === 0 || error.status >= 500) ? "We couldn’t confirm this payment. Before you try again, check Your promotions to see if it went through." : errorText(error));
      working.current = false; setBusy(false);
    }
  }

  if (!quote) return issue ? <div className="prm-short"><p className="ct-error-text" role="alert">{issue}</p><div className="mb-actions"><button type="button" className="ct-button" onClick={() => setAttempt(n => n + 1)}>Try again</button><button type="button" className="ct-button ct-button-soft" onClick={() => go("budget")}>Change budget</button></div></div>
    : <Loading text="Getting your summary ready…" />;

  const open = terms.basePriceApproved || mine.checkout.simulated;
  const canCredit = Boolean(credit && credit.availableMinor >= minor) && open;
  const useWallet = Boolean(wallet.data?.payPromotions) && open;
  const canWallet = useWallet && wallet.data!.balanceMinor >= minor;
  const canCard = !quote.checkout.reason;
  const methods: { key: PayWith; name: string; note: string }[] = [
    ...(canCredit ? [{ key: "credit" as const, name: `${credit!.plan} plan credit`, note: `${formatMinor(credit!.currency, credit!.availableMinor)} left until ${creditEnds(credit!)}` }] : []),
    ...(canWallet ? [{ key: "wallet" as const, name: "Matlao wallet", note: `${formatMinor(wallet.data!.currency, wallet.data!.balanceMinor)} in it` }] : []),
    ...(canCard ? [{ key: "card" as const, name: "Card or Mobile Money", note: quote.checkout.simulated ? "Simulated, no real money" : "Pay on a secure page" }] : []),
  ];
  const method = methods.find(item => item.key === picked) ?? methods[0];
  const quiet = quietNote(quote.reach, range.least, terms.deliveryDays);
  const likely = likelyViews(quote.reach, range.most);
  const paused = isPaused(quote.checkout.reason);
  const amount = formatMinor(terms.currency, minor);
  return <>
    {repricedNote && <p className="prm-note" role="alert">Our prices have just changed. Nothing was charged. Check what your budget buys now, then pay.</p>}
    <dl className="prm-summary">
      <div><dt>Post</dt><dd>{title}</dd></div>
      <div><dt>Who sees it</dt><dd>{audience}<button type="button" className="ct-text-button" onClick={() => go("who")}>Change<span className="sf-sr"> who sees it</span></button></dd></div>
      {extras.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      <div><dt>Budget</dt><dd>{shortMoney(terms.currency, minor)}<button type="button" className="ct-text-button" onClick={() => go("budget")}>Change<span className="sf-sr"> budget</span></button></dd></div>
      <div><dt>Your budget buys</dt><dd>{views[0].toUpperCase() + views.slice(1)}</dd></div>
      {likely !== null && <div><dt>Likely in {terms.deliveryDays} days</dt><dd>About {likely.toLocaleString("en-GB")} {likely === 1 ? "view" : "views"}</dd></div>}
      <div><dt>Runs for</dt><dd>{terms.deliveryDays} days, once approved</dd></div>
    </dl>
    {quote.audience.problem ? <div className="prm-short"><p className="ct-error-text" role="alert">{quote.audience.problem}</p>
      <div className="mb-actions">{wholeCountry && <button type="button" className="ct-button" onClick={wholeCountry}>Show it to everyone in {countryName}</button>}<button type="button" className="ct-button ct-button-soft" onClick={() => go("budget")}>Change budget</button></div></div>
    : <>
      {quiet && <p className="prm-note">{quiet}</p>}
      {quote.reach && <details className="prm-details"><summary>How we worked this out</summary><ReachSummary reach={quote.reach} /></details>}
      {paused ? <p className="prm-short" role="status">Promoting is paused right now, so nothing can be paid for. Your choices are kept on this device for a day.</p> : wallet.loading && !wallet.data ? <Loading text="Checking your wallet…" /> : <>
        {wallet.error && <p className="ct-error-text" role="alert">We couldn’t open your wallet. {wallet.error} <button type="button" className="ct-text-button" onClick={wallet.reload}>Try again</button></p>}
        {methods.length > 1 && <fieldset className="prm-options prm-methods"><legend>Pay with</legend>{methods.map(item => <label key={item.key} className="prm-option"><input type="radio" name="prm-pay" checked={item.key === method?.key} disabled={busy} onChange={() => setPicked(item.key)} /><span><strong>{item.name}</strong><small>{item.note}</small></span></label>)}</fieldset>}
        {methods.length === 1 && <p className="prm-with">Pay with <strong>{method!.name}</strong> <span>({method!.note})</span></p>}
        {method?.key === "card" && !quote.checkout.simulated ? <CardButton amount={amount} busy={busy} pay={before => pay("card", before)} />
          : method ? <button type="button" className="ct-button prm-main" disabled={busy} onClick={() => void pay(method.key)}>{busy ? "Paying…" : `Pay ${amount}${method.key === "card" ? " (simulated)" : ""}`}</button>
          : useWallet ? <AddMoney wallet={wallet.data!} needMinor={minor} csrfToken={csrfToken} onError={setIssue} reload={wallet.reload} leaving={() => saveProgress({ ...progress, at: Date.now(), adding: true })} />
          : !wallet.error && <p className="ct-muted">{quote.checkout.reason}</p>}
        {issue && <p className="ct-error-text" role="alert">{issue}{issue.includes("Your promotions") && <> <Link href="/promote/results/">Open Your promotions</Link></>}</p>}
        <PayRules credit={method?.key === "credit"} />
        <p className="prm-fine">If some budget is left after {terms.deliveryDays} days, you can run it for longer at no extra cost.</p>
      </>}
    </>}
  </>;
}

/** Card payments need a name for the receipt, so only they ask for it. */
function CardButton({ amount, busy, pay }: { amount: string; busy: boolean; pay: (before: () => Promise<void>) => Promise<void> }) {
  const billing = useBillingName();
  return <>
    <BillingNameField billing={billing} disabled={busy} />
    <button type="button" className="ct-button prm-main" disabled={busy || !billing.valid} onClick={() => void pay(billing.save)}>{busy ? "Working…" : `Continue to pay ${amount}`}</button>
  </>;
}
