"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, errorText } from "./api";
import { BillingNameField, useBillingName } from "./BillingName";
import { AddMoney, BackLink, BudgetChoice, PayRules, PayingNotice, PlaceSearch, PostPicture, budgetReady, usePostPictures, type Mine, type PostOptions, type WalletBrief } from "./promote-shared";
import { NOT_A_PROMISE, isPaused, isUnpaid, pausedText, viewsText } from "./promote-plan";
import { formatMinor } from "./promotion-rules";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { viewerScope } from "./social-scope";

// Several posts in several places in one payment (M-108), on its own page (M-148). One
// promotion is made for each post and place, each with the same budget and checked by staff.
type BundleQuote = { checkout: { reason: string | null; soldHere?: boolean; simulated: boolean }; currency: string; baseImpressionMicros?: number; clickMultiplier?: number; deliveryDays?: number; items: { postId: string; country: string; placeId?: string | null; place: { id: string; name: string } | null; problem: string | null }[]; campaigns: number; totalMinor: number; walletMinor: number; agreed?: { id: string; at: string; digest: string } };
type Target = { country: string; placeId: string | null; label: string };
const MAX_POSTS = 10, MAX_PLACES = 5, MAX_ALL = 20, FIRST_POSTS = 8;

/** A post id from a pasted Matlao post link, or a bare id. */
export function postIdFrom(text: string): string | null {
  const value = text.trim();
  const fromLink = /[?&]id=([0-9a-f-]{36})/i.exec(value)?.[1];
  const id = fromLink ?? (/^[0-9a-f-]{36}$/i.test(value) ? value : null);
  return id ? id.toLowerCase() : null;
}

export default function PromoteSeveral() { return <AccountRequired><Several /></AccountRequired>; }

function Several() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, scope);
  const wallet = useResource<WalletBrief>(session ? "/api/wallet" : null, scope);
  const pictures = usePostPictures(Boolean(session), scope);
  if (mine.error) return <div className="ct-page"><Problem message={mine.error} retry={mine.reload} /></div>;
  if (!mine.data || !session) return <div className="ct-page"><Loading text="Opening your posts…" /></div>;
  return <div className="ct-page prm-page">
    <BackLink href="/promote/">Promote</BackLink>
    <header className="prm-head"><h1>Promote several posts</h1>{mine.data.checkout.soldHere !== false && <p>Pick your posts and places. You pay once for all of them.</p>}</header>
    <PayingNotice mine={mine.data} />
    {mine.data.checkout.soldHere === false ? null : mine.data.canBuy ? <SeveralForm mine={mine.data} wallet={wallet.data} reloadWallet={wallet.reload} pictures={pictures} csrfToken={session.csrfToken} /> : <p className="ct-muted">{mine.data.buyReason}</p>}
  </div>;
}

function SeveralForm({ mine, wallet, reloadWallet, pictures, csrfToken }: { mine: Mine; wallet: WalletBrief | null; reloadWallet: () => void; pictures: Record<string, string>; csrfToken: string }) {
  const { terms } = mine;
  const router = useRouter();
  const home = terms.countries.GH ? "GH" : Object.keys(terms.countries)[0] ?? "GH";
  const [chosen, setChosen] = useState<string[]>([]);
  const [added, setAdded] = useState<{ id: string; title: string }[]>([]);
  const [all, setAll] = useState(false);
  const [link, setLink] = useState("");
  const [targets, setTargets] = useState<Target[]>([{ country: home, placeId: null, label: `Everyone in ${terms.countries[home] ?? home}` }]);
  const [country, setCountry] = useState(home);
  const [budget, setBudget] = useState(String(terms.minimumBudgetMinor / 100));
  const [quote, setQuote] = useState<BundleQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [paid, setPaid] = useState("");
  const [pending, setPending] = useState<{ bundleId: string; paymentUrl: string | null; simulated: boolean; total: string } | null>(null);
  // The last answer was lost: nothing more can be paid until the server has been asked what happened.
  const [unsure, setUnsure] = useState(false);
  const working = useRef(false);
  const top = useRef<HTMLHeadingElement>(null);
  const reviewing = Boolean(quote);
  const start = useRef<HTMLHeadingElement>(null);
  const goBack = () => { setQuote(null); setTimeout(() => start.current?.focus(), 0); };
  useEffect(() => { if (reviewing || paid || pending) { window.scrollTo(0, 0); top.current?.focus({ preventScroll: true }); } }, [reviewing, paid, pending]);
  const posts = [...added, ...mine.posts].filter((item, index, list) => list.findIndex(other => other.id === item.id) === index);
  const shown = all ? posts : posts.slice(0, FIRST_POSTS + added.length);
  const toggle = (id: string) => setChosen(list => list.includes(id) ? list.filter(item => item !== id) : [...list, id]);
  const addTarget = (target: Target) => setTargets(list => list.some(item => item.country === target.country && item.placeId === target.placeId) ? list : [...list, target]);
  const minor = budgetReady(terms, budget);
  const count = chosen.length * targets.length;
  const tooMany = chosen.length > MAX_POSTS ? `Choose at most ${MAX_POSTS} posts.` : targets.length > MAX_PLACES ? `Choose at most ${MAX_PLACES} places.` : count > MAX_ALL ? `That makes ${count} promotions. The most at once is ${MAX_ALL}.` : "";
  const body = { postIds: chosen, targets: targets.map(({ country, placeId }) => ({ country, placeId })), budget };
  const titleOf = (id: string) => posts.find(item => item.id === id)?.title ?? "Post";
  const open = terms.basePriceApproved || mine.checkout.simulated;

  async function act(fn: () => Promise<void>, paying = false) {
    if (working.current) return;
    working.current = true; setBusy(true); setIssue("");
    // A lost answer is not a failed payment, so never invite a second one.
    try { await fn(); } catch (error) {
      if (paying && error instanceof ApiError && (error.status === 0 || error.status >= 500)) { setUnsure(true); return; }
      setIssue(errorText(error));
      // Prices move while a member reads: show what the budget buys now, under the reason, before another try.
      if (paying && error instanceof ApiError && error.status === 409) {
        try { setQuote(await api<BundleQuote>("/api/promotions/bundle/quote", { method: "POST", csrfToken, body })); reloadWallet(); } catch { goBack(); }
      }
    } finally { working.current = false; setBusy(false); }
  }
  const addLink = () => act(async () => {
    const id = postIdFrom(link);
    if (!id) throw new Error("Paste a Matlao post link, for example one copied from a post’s Share button.");
    const found = await api<PostOptions>(`/api/promotions/posts/${encodeURIComponent(id)}`);
    if (!found.post || !found.allowed) throw new Error(found.reason ?? "This post can’t be promoted.");
    const title = `${found.post.title} · ${found.post.creator.displayName}`;
    setAdded(list => list.some(item => item.id === id) ? list : [...list, { id, title }]);
    setChosen(list => list.includes(id) ? list : [...list, id]);
    setLink("");
  });
  const review = () => act(async () => { setQuote(await api<BundleQuote>("/api/promotions/bundle/quote", { method: "POST", csrfToken, body })); reloadWallet(); });
  type Bought = { bundleId: string; status: string; campaigns: number; totalMinor: number; currency: string; simulated: boolean; paymentUrl: string | null };
  // A repeated request answers with the first purchase, perhaps made the other way, so the page goes by what the server says happened.
  const buy = (method: "wallet" | "checkout") => api<Bought>("/api/promotions/bundle/" + method, { method: "POST", csrfToken, body: { ...body, agreed: quote?.agreed } }).then(made => {
    const total = formatMinor(made.currency, made.totalMinor);
    if (made.status === "paid") setPaid(`You paid ${total} for ${made.campaigns} promotions.`);
    else if (made.status === "awaiting_payment" && (made.simulated || made.paymentUrl)) setPending({ bundleId: made.bundleId, paymentUrl: made.paymentUrl, simulated: made.simulated, total });
    else { router.push("/promote/results/"); return; }
    setQuote(null); setChosen([]); reloadWallet();
  });
  const fromWallet = () => act(() => buy("wallet"), true);
  const checkout = (before?: () => Promise<void>) => act(async () => {
    // Saving the receipt name comes before any payment, so its failure is a plain one.
    if (before) try { await before(); } catch (error) { throw new Error(errorText(error)); }
    await buy("checkout");
  }, true);
  const askServer = () => act(async () => {
    const known = new Set(mine.campaigns.map(item => item.id));
    const look = async () => (await api<Mine>("/api/promotions/me")).campaigns.filter(item => !known.has(item.id) && chosen.includes(item.post.id));
    let made = await look();
    // The server may still be finishing the first try.
    if (!made.length) { await new Promise(resolve => setTimeout(resolve, 4000)); made = await look(); }
    const settled = made.filter(item => !isUnpaid(item.status) && item.status !== "cancelled");
    reloadWallet();
    if (settled.length) { setUnsure(false); setPaid(`Your payment for ${settled.length} promotions went through.`); setQuote(null); setChosen([]); }
    else if (made.some(item => isUnpaid(item.status))) router.push("/promote/results/");
    // The same quote stays: if the first request still arrives late, its confirmation makes the next press find it instead of paying twice.
    else { setUnsure(false); setIssue("That payment did not go through. You can try again."); }
  });
  const simulate = (bundleId: string) => act(async () => {
    await api(`/api/promotions/bundle/${encodeURIComponent(bundleId)}/simulate`, { method: "POST", csrfToken });
    setPending(null); setPaid("Simulated payment recorded. No real money moved.");
  });
  const error = issue && <p className="ct-error-text" role="alert">{issue}</p>;

  if (paid) return <section className="prm-done"><h2 ref={top} tabIndex={-1}>Paid. We’ve got it from here</h2><p>{paid} We check each one before it runs.</p><Link className="ct-button" href="/promote/results/">See your promotions</Link></section>;
  if (pending) return <section className="prm-done"><h2 ref={top} tabIndex={-1}>One thing left: pay {pending.total}</h2><p>Your promotions are saved. They go to our team once the payment is confirmed.</p>
    {pending.simulated ? <button type="button" className="ct-button" disabled={busy} onClick={() => void simulate(pending.bundleId)}>Simulate payment of {pending.total}</button> : pending.paymentUrl && <a className="ct-button" href={pending.paymentUrl} rel="noopener">Pay {pending.total}</a>}<PayRules />{error}</section>;
  if (quote) {
    const problems = quote.items.filter(item => item.problem);
    const total = formatMinor(quote.currency, quote.totalMinor);
    const useWallet = Boolean(wallet?.payPromotions) && open;
    // The quote keeps the balance it was made with; money may have arrived since.
    const balance = wallet?.balanceMinor ?? quote.walletMinor;
    const enough = balance >= quote.totalMinor;
    return <section className="prm-step">
      <h2 ref={top} tabIndex={-1}>Check and pay</h2>
      <ul className="prm-check-list">{quote.items.map(item => <li key={item.postId + item.country + (item.placeId ?? "")}><strong>{titleOf(item.postId)}</strong><span>{targets.find(t => t.country === item.country && t.placeId === (item.placeId ?? null))?.label ?? item.place?.name ?? item.country}</span>{item.problem && <small className="ct-error-text">{item.problem}</small>}</li>)}</ul>
      {problems.length ? <p className="ct-error-text" role="alert">{problems.length === 1 ? "One of these can’t run." : `${problems.length} of these can’t run.`} Go back and remove the post or place. Nothing is paid until every one can run.</p> : unsure ? <div className="prm-short"><p className="ct-error-text" role="alert">We couldn’t confirm this payment. Check whether it went through before you pay again.</p><button type="button" className="ct-button prm-main" disabled={busy} onClick={() => void askServer()}>{busy ? "Checking…" : "Check now"}</button></div>
      : isPaused(quote.checkout) ? <p className="prm-short" role="status">{pausedText(quote.checkout, "Promoting is paused right now, so nothing can be paid for.")}</p> : <>
        <dl className="prm-summary"><div><dt>{quote.campaigns} {quote.campaigns === 1 ? "promotion" : "promotions"}, {quote.deliveryDays ?? terms.deliveryDays} days each</dt><dd>{total}</dd></div>{minor !== null && <div><dt>Each budget buys</dt><dd>{viewsText(minor, quote.baseImpressionMicros ?? terms.baseImpressionMicros, quote.clickMultiplier ?? terms.clickMultiplier).replace(/^a/, "A")}</dd></div>}</dl>
        <p className="prm-note">{NOT_A_PROMISE}</p>
        {useWallet && enough && <><button type="button" className="ct-button prm-main" disabled={busy} onClick={() => void fromWallet()}>{busy ? "Paying…" : `Pay ${total} from wallet`}</button><p className="prm-fine">Your wallet has {formatMinor(quote.currency, balance)}.</p></>}
        {!quote.checkout.reason && (quote.checkout.simulated ? <button type="button" className={"ct-button prm-main" + (useWallet && enough ? " ct-button-soft" : "")} disabled={busy} onClick={() => void checkout()}>Pay {total} (simulated)</button>
          : <CardPay label={`Pay ${total} by card or Mobile Money`} soft={useWallet && enough} busy={busy} pay={checkout} />)}
        {quote.checkout.reason && !(useWallet && enough) && (useWallet && wallet ? <AddMoney wallet={wallet} needMinor={quote.totalMinor} csrfToken={csrfToken} onError={setIssue} reload={reloadWallet} /> : <p className="ct-muted">{quote.checkout.reason}</p>)}
        <PayRules />
      </>}
      {error}
      <button type="button" className="ct-text-button" disabled={busy || unsure} onClick={goBack}>‹ Change posts, places or budget</button>
    </section>;
  }
  return <form className="prm-several" onSubmit={event => { event.preventDefault(); void review(); }}>
    <section aria-labelledby="prm-s-posts"><h2 id="prm-s-posts" ref={start} tabIndex={-1}>1. Which posts?</h2>
      {posts.length ? <ul className="prm-posts is-choice">{shown.map(post => <li key={post.id}><label><input type="checkbox" checked={chosen.includes(post.id)} onChange={() => toggle(post.id)} /><PostPicture url={pictures[post.id]} /><strong>{post.title}</strong></label></li>)}</ul> : <p className="ct-muted">You have no public posts yet. You can add someone else’s below.</p>}
      {posts.length > shown.length && <button type="button" className="ct-button ct-button-soft" onClick={() => setAll(true)}>Show all {posts.length} posts</button>}
      <details className="prm-details"><summary>Add another member’s post</summary>
        <label className="ct-field">Post link<span className="pr-inline"><input value={link} placeholder="Paste the link" onChange={event => setLink(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void addLink(); } }} /><button type="button" className="ct-button ct-button-soft" disabled={busy || !link.trim()} onClick={() => void addLink()}>Add</button></span></label>
        <p className="prm-fine">Only posts whose creator allows it. They stay credited.</p>
      </details>
    </section>
    <section aria-labelledby="prm-s-places"><h2 id="prm-s-places">2. Where?</h2>
      <ul className="pr-chips">{targets.map(target => <li key={target.country + (target.placeId ?? "")}>{target.label}<button type="button" aria-label={"Remove " + target.label} onClick={() => setTargets(list => list.filter(item => item !== target))}>×</button></li>)}</ul>
      {!targets.length && <p className="ct-muted">Add at least one place.</p>}
      <details className="prm-details"><summary>Add a place</summary>
        <label className="ct-field">Country<select value={country} onChange={event => setCountry(event.target.value)}>{Object.entries(terms.countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
        <button type="button" className="ct-button ct-button-soft" onClick={() => addTarget({ country, placeId: null, label: `Everyone in ${terms.countries[country] ?? country}` })}>Add everyone in {terms.countries[country] ?? country}</button>
        <PlaceSearch country={country} countryName={terms.countries[country] ?? country} label="Or one town or area" onPick={place => addTarget({ country, placeId: place.id, label: place.name })} />
      </details>
    </section>
    <section aria-labelledby="prm-s-budget"><h2 id="prm-s-budget">3. How much for each one?</h2>
      <BudgetChoice terms={terms} value={budget} onChange={setBudget} maxMultiple={terms.clickMultiplier} legend="Budget for each promotion" />
    </section>
    <div className="prm-total" aria-live="polite">{count > 0 && minor !== null ? <><strong>{formatMinor(terms.currency, minor * count)} in all</strong><span>{chosen.length} {chosen.length === 1 ? "post" : "posts"} in {targets.length} {targets.length === 1 ? "place" : "places"}, {viewsText(minor, terms.baseImpressionMicros, terms.clickMultiplier)} each</span></> : <span>Choose at least one post and one place.</span>}</div>
    {tooMany && <p className="ct-error-text" role="alert">{tooMany}</p>}
    {error}
    <button type="submit" className="ct-button prm-main" disabled={busy || !count || minor === null || Boolean(tooMany)}>{busy ? "Checking…" : "Next"}</button>
  </form>;
}

function CardPay({ label, soft, busy, pay }: { label: string; soft: boolean; busy: boolean; pay: (before: () => Promise<void>) => Promise<void> }) {
  const billing = useBillingName();
  return <><BillingNameField billing={billing} disabled={busy} /><button type="button" className={"ct-button prm-main" + (soft ? " ct-button-soft" : "")} disabled={busy || !billing.valid} onClick={() => void pay(billing.save)}>{label}</button></>;
}
