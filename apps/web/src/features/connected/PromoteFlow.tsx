"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, errorText } from "./api";
import { BillingNameField, useBillingName } from "./BillingName";
import type { Post } from "./contracts";
import { NOT_A_PROMISE, PLACEMENTS, PROMOTE_STEPS, clearProgress, isPaused, isUnpaid, pausedText, placementsOf, promoteHref, promoteStep, readProgress, saveProgress, shortMoney, viewsText, type PromoteChoices, type PromoteProgress } from "./promote-plan";
import { AddMoney, BackLink, BudgetChoice, PayRules, PayingNotice, PostPicture, budgetReady, creditEnds, pictureOf, type Campaign, type Mine, type PostOptions, type WalletBrief } from "./promote-shared";
import { formatMinor } from "./promotion-rules";
import { primeResource, useResource } from "./resource";
import { useSession } from "./session";
import { Loading } from "./Shell";
import { WhoStep } from "./PromoteWho";
import { hoursOf } from "./SponsorSpots";
import { viewerScope } from "./social-scope";

// The three steps of promoting one post (M-148). Each asks one question; everything a member
// rarely changes waits under "More options" with a sensible choice already made.
type Quote = { baseImpressionMicros: number; maxMultiple: number; deliveryDays: number; audience: { problem: string | null }; checkout: { reason: string | null; soldHere?: boolean; simulated: boolean } };
type PayWith = "credit" | "wallet" | "card";
const STEP_NAME = { who: "Audience", budget: "Budget", pay: "Pay" } as const;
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
  const request = {
    postId, country: choices.country, placeId: choices.place?.id ?? null, budget: choices.budget.trim(), beneficiaryOfferingId: beneficiary || null,
    placements: placementsOf(choices.placements, own, Boolean(choices.place)), interests: choices.interests, hours: hoursOf(choices.dayparts), frequencyCap: choices.weekly,
  };
  // Names the exact choices an unpaid promotion was made for. The service that counts by default
  // follows from the services on the post, so those stand in for it.
  const draftKey = JSON.stringify({ ...choices, budget: choices.budget.trim(), services: options.data?.beneficiaries.map(item => item.offeringId) });
  // Every choice that differs from the usual ones is said again before paying (M-148).
  const counted = options.data?.beneficiaries.find(item => item.offeringId === beneficiary);
  const extras: [string, string][] = [
    ...(choices.interests.length ? [["Only people into", choices.interests.join(", ")] as [string, string]] : []),
    ...(choices.dayparts.length ? [["Time of day", choices.dayparts.join(", ")] as [string, string]] : []),
    ...(choices.place ? [["Shows in", "Explore results"] as [string, string]] : [...request.placements].sort().join() !== "feed,search" ? [["Shows in", PLACEMENTS.filter(([key]) => request.placements.includes(key)).map(([, label]) => label).join(", ")] as [string, string]] : []),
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
          <WhoStep choices={choices} change={change} mine={mine} own={own} options={options.data} beneficiary={beneficiary} submit="Next" />
        </form>}
        {step === "budget" && !(options.error && !options.data) && <form onSubmit={event => { event.preventDefault(); if (minor !== null) go("pay"); }}>
          <BudgetChoice terms={terms} value={choices.budget} onChange={budget => change({ budget })} maxMultiple={options.data ? maxMultiple : null} legend="Budget" />
          <p className="prm-fine">Runs for {terms.deliveryDays} days. You pay once, and never more than you choose.</p>
          <button type="submit" className="ct-button prm-main" disabled={minor === null || !options.data}>Next</button>
          <details className="prm-details"><summary>Why is it a range?</summary><p>A view costs little. When someone opens your post{beneficiary ? " or sends an enquiry" : ""}, that costs more, so the budget buys fewer views but more interest. <Link href="/promote/how-it-works/">See the prices</Link></p></details>
        </form>}
        {step === "pay" && (options.data ? minor === null ? <><p>Choose a budget first.</p><button type="button" className="ct-button" onClick={() => go("budget")}>Choose a budget</button></>
          : <PayStep key={JSON.stringify(request)} mine={mine} wallet={wallet} request={request} draftKey={draftKey} minor={minor} audience={audience} title={title} extras={extras} reloadMine={reloadMine} progress={progress} setProgress={setProgress} go={go} wholeCountry={choices.place ? () => { change({ place: null }); heading.current?.focus(); } : null} countryName={terms.countries[choices.country] ?? ""} />
          : !options.error && <Loading text="Getting your summary ready…" />)}
      </div>
      <aside className="prm-preview" aria-label="Your post">
        <PostPicture url={image} />
        <div><small>Sponsored</small><strong>{title}</strong>{post && !post.own && <span>By {post.creator.displayName}. They stay credited, and you show as “Promoted by”.</span>}</div>
      </aside>
    </div>
  </div>;
}

function PayStep({ mine, reloadMine, wallet, request, draftKey, minor, audience, extras, title, progress, setProgress, go, wholeCountry, countryName }: {
  mine: Mine; reloadMine: () => void; wallet: Read<WalletBrief>; extras: [string, string][]; request: Record<string, unknown>; draftKey: string; minor: number; audience: string; title: string;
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
      .then(sent => {
        const answer = { ...sent, deliveryDays: sent.deliveryDays ?? terms.deliveryDays };
        setQuote(answer);
        // An admin changed the prices since the budget step: said here, because the range is no longer the one shown there.
        if (answer.baseImpressionMicros !== terms.baseImpressionMicros || answer.deliveryDays !== terms.deliveryDays || answer.maxMultiple !== (request.beneficiaryOfferingId ? terms.enquiryMultiplier : terms.clickMultiplier)) { reloadMine(); setRepricedNote(true); }
      }).catch(error => { if (!controller.signal.aborted) setIssue(errorText(error)); });
    return () => controller.abort();
  }, [key, csrfToken, attempt]);

  // The page after paying is fetched while the summary is read, so it opens at once (M-229).
  useEffect(() => { router.prefetch("/promote/results/"); }, [router]);
  /** `paid` is the server's answer to the payment: with it the next page has its list and asks for nothing first. */
  const done = (id: string, paid?: Campaign) => {
    if (paid) primeResource("/api/promotions/me", { ...mine, campaigns: [paid, ...mine.campaigns.filter(campaign => campaign.id !== paid.id)] });
    clearProgress(); router.replace("/promote/results/?new=" + encodeURIComponent(id));
  };

  /** The unpaid promotion for exactly these choices: made once, then reused by every try. Null when an earlier try turns out to be paid. */
  async function draftId(): Promise<string | null> {
    // The prices and days on the screen are part of what the draft was made for; the server refuses to make one with others.
    const seen = { baseImpressionMicros: quote!.baseImpressionMicros, maxMultiple: quote!.maxMultiple, deliveryDays: quote!.deliveryDays };
    const madeFor = draftKey + JSON.stringify(seen);
    if (progress.draft?.key === madeFor) return progress.draft.id;
    const old = progress.draft;
    // The answer to an earlier try may have been lost, so it is read before anything new can be paid.
    if (old) {
      const before = await api<Campaign>(`/api/promotions/${encodeURIComponent(old.id)}`).catch(error => { if (error instanceof ApiError && error.status === 404) return null; throw error; });
      if (before && before.status !== "draft" && before.status !== "cancelled") { done(old.id); return null; }
    }
    const made = await api<Campaign>("/api/promotions", { method: "POST", csrfToken, body: { ...request, seen } });
    const next = { ...progress, at: Date.now(), draft: { id: made.id, key: madeFor } };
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
        done(id, opened.simulated ? await act(id, "simulate") : opened);
      } else done(id, await act(id, method));
    } catch (error) {
      // The answer may have been lost after the payment went through, so ask before saying it failed.
      const now = id ? await api<Campaign>(`/api/promotions/${encodeURIComponent(id)}`).catch(() => null) : null;
      if (now && (!isUnpaid(now.status) && now.status !== "cancelled" || now.status === "awaiting_payment")) { done(id); return; }
      // Said by the server before any payment step, so it holds even when the read just above failed.
      const repriced = error instanceof ApiError && error.status === 409 && /prices changed/i.test(error.message);
      const unpaid = id || progress.draft?.id;
      if (repriced) { if (unpaid) void api(`/api/promotions/${encodeURIComponent(unpaid)}/cancel`, { method: "POST", csrfToken }).catch(() => undefined); reloadMine(); setAttempt(n => n + 1); setRepricedNote(true); }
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
  // The prices of this very answer, so the range is what this payment buys even if they moved since the last step.
  const views = viewsText(minor, quote.baseImpressionMicros, quote.maxMultiple);
  const paused = isPaused(quote.checkout);
  const amount = formatMinor(terms.currency, minor);
  return <>
    {repricedNote && !quote.audience.problem && !paused && <p className="prm-note" role="alert">What your budget buys has just changed. Nothing was charged. Check it here, then pay.</p>}
    <dl className="prm-summary">
      <div><dt>Post</dt><dd>{title}</dd></div>
      <div><dt>Who sees it</dt><dd>{audience}<button type="button" className="ct-text-button" onClick={() => go("who")}>Change<span className="sf-sr"> who sees it</span></button></dd></div>
      {extras.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
      <div><dt>Budget</dt><dd>{shortMoney(terms.currency, minor)}<button type="button" className="ct-text-button" onClick={() => go("budget")}>Change<span className="sf-sr"> budget</span></button></dd></div>
      <div><dt>Your budget buys</dt><dd>{views[0].toUpperCase() + views.slice(1)}</dd></div>
      <div><dt>Runs for</dt><dd>{quote.deliveryDays} days, once approved</dd></div>
    </dl>
    {quote.audience.problem ? <div className="prm-short"><p className="ct-error-text" role="alert">{quote.audience.problem}</p>
      <div className="mb-actions">{wholeCountry && <button type="button" className="ct-button" onClick={wholeCountry}>Show it to everyone in {countryName}</button>}<button type="button" className="ct-button ct-button-soft" onClick={() => go("who")}>Change who sees it</button></div></div>
    : <>
      <p className="prm-note">{NOT_A_PROMISE}</p>
      {paused ? <p className="prm-short" role="status">{pausedText(quote.checkout, "Promoting is paused right now, so nothing can be paid for.")} Your choices are kept on this device for a day.</p> : wallet.loading && !wallet.data ? <Loading text="Checking your wallet…" /> : <>
        {wallet.error && <p className="ct-error-text" role="alert">We couldn’t open your wallet. {wallet.error} <button type="button" className="ct-text-button" onClick={wallet.reload}>Try again</button></p>}
        {methods.length > 1 && <fieldset className="prm-options prm-methods"><legend>Pay with</legend>{methods.map(item => <label key={item.key} className="prm-option"><input type="radio" name="prm-pay" checked={item.key === method?.key} disabled={busy} onChange={() => setPicked(item.key)} /><span><strong>{item.name}</strong><small>{item.note}</small></span></label>)}</fieldset>}
        {methods.length === 1 && <p className="prm-with">Pay with <strong>{method!.name}</strong> <span>({method!.note})</span></p>}
        {method?.key === "card" && !quote.checkout.simulated ? <CardButton amount={amount} busy={busy} pay={before => pay("card", before)} />
          : method ? <button type="button" className="ct-button prm-main" disabled={busy} onClick={() => void pay(method.key)}>{busy ? "Paying…" : `Pay ${amount}${method.key === "card" ? " (simulated)" : ""}`}</button>
          : useWallet ? <AddMoney wallet={wallet.data!} needMinor={minor} csrfToken={csrfToken} onError={setIssue} reload={wallet.reload} leaving={() => saveProgress({ ...progress, at: Date.now(), adding: true })} />
          : !wallet.error && <p className="ct-muted">{quote.checkout.reason}</p>}
        {issue && <p className="ct-error-text" role="alert">{issue}{issue.includes("Your promotions") && <> <Link href="/promote/results/">Open Your promotions</Link></>}</p>}
        <PayRules credit={method?.key === "credit"} />
        <p className="prm-fine">If some budget is left after {quote.deliveryDays} days, it stays on this promotion. You can run it for longer at no extra cost.</p>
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
