"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { postPath } from "./mode";
import { STATUS_WORD, boughtTogether, budgetUsed, ideaText, isLive, isPaused, isUnpaid, promoteHref, shortMoney, stopsOpenPayment, viewsSoFar, viewsText, whereItShows, type Idea } from "./promote-plan";
import { ChangeAudience } from "./PromoteWho";
import { BackLink, PayRules, PayingNotice, PostPicture, usePostPictures, type Campaign, type Mine, type WalletBrief } from "./promote-shared";
import { STATUS_HELP, formatMicros, formatMinor } from "./promotion-rules";
import { QuickQuestion } from "./QuickQuestion";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { viewerScope } from "./social-scope";

// Your promotions (M-148): what needs doing, what is running and what is finished, in that order.
export default function PromoteResults() { return <AccountRequired><Results /></AccountRequired>; }

const day = (value: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", timeZone: "Africa/Accra" }).format(new Date(value));
type Step = (campaign: Campaign, action: string, done: string) => Promise<void>;
/** The answer to a change of audience, said on the promotion's own card. */
type Saved = { id: string; at: number; text: string; bad?: boolean };
type Ideas = { campaigns: { campaignId: string; ideas: Idea[] }[] };

function Results() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const router = useRouter();
  const params = useSearchParams();
  const fresh = params.get("new");
  const changing = params.get("change");
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, scope);
  const pictures = usePostPictures(Boolean(session), scope);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  const working = useRef(false);
  // Coming back from "Change who sees it" without saving, the focus returns to where it was.
  const left = useRef<string | null>(null);
  const unpaid = mine.data?.campaigns.filter(c => isUnpaid(c.status)) ?? [];
  // The balance is only needed when something is waiting to be paid for.
  const wallet = useResource<WalletBrief>(session && unpaid.length ? "/api/wallet" : null, scope);
  // An earlier "Saved" belongs to the earlier change.
  useEffect(() => { if (changing) setSaved(null); }, [changing]);
  // Ways to reach more people are only worked out while a promotion can still use them.
  const ideas = useResource<Ideas>(session && mine.data?.campaigns.some(c => c.canChangeAudience) ? "/api/promotions/ideas" : null, scope);
  if (mine.error) return <div className="ct-page"><Problem message={mine.error} retry={mine.reload} /></div>;
  if (!mine.data || !session) return <div className="ct-page"><Loading text="Opening your promotions…" /></div>;
  const { campaigns, terms, checkout } = mine.data;
  const open = terms.basePriceApproved || checkout.simulated;
  const paused = stopsOpenPayment(checkout);
  const step: Step = async (campaign, action, done) => {
    if (working.current) return;
    working.current = true; setBusy(true); setIssue(""); setNotice("");
    try { await api(`/api/promotions/${encodeURIComponent(campaign.id)}/${action}`, { method: "POST", csrfToken: session.csrfToken }); setNotice(done); }
    catch (error) { setIssue(errorText(error)); }
    finally { working.current = false; setBusy(false); mine.reload(); wallet.reload(); }
  };
  const audienceSaved = (c: Campaign) => {
    setSaved({ id: c.id, at: Date.now(), text: c.status === "active" ? "Saved. It can take up to 30 minutes until only these people see it." : `Saved. Press “Run ${c.deliveryDays} more days” to start it again.` });
    mine.reload(); ideas.reload();
  };
  const follow = async (c: Campaign, idea: Idea) => {
    if (working.current) return;
    working.current = true; setBusy(true); setSaved(null);
    try { await api(`/api/promotions/${encodeURIComponent(c.id)}/audience`, { method: "PUT", csrfToken: session.csrfToken, body: idea.audience }); audienceSaved(c); }
    catch (error) { setSaved({ id: c.id, at: Date.now(), text: errorText(error), bad: true }); }
    finally { working.current = false; setBusy(false); }
  };
  const back = () => router.replace("/promote/results/", { scroll: false });
  if (changing) left.current = changing;
  const chosen = campaigns.find(c => c.id === changing && c.canChangeAudience);
  if (chosen) return <ChangeAudience key={chosen.id} campaign={chosen} mine={mine.data} back={back} saved={() => { audienceSaved(chosen); back(); }} />;
  const live = campaigns.filter(c => isLive(c.status));
  const past = campaigns.filter(c => !isUnpaid(c.status) && !isLive(c.status));
  const added = campaigns.find(c => c.id === fresh);
  const card = (c: Campaign) => <PromotionCard key={c.id} campaign={c} picture={pictures[c.post.id]} busy={busy} step={step} follow={follow} saved={saved?.id === c.id ? saved : null} returning={left.current === c.id} canChange={mine.data!.canBuy && c.canChangeAudience} slow={ideas.data?.campaigns.find(item => item.campaignId === c.id)?.ideas ?? null}
    country={terms.countries[c.country] ?? c.country} canCard={!checkout.reason} checkAgain={mine.reload} paused={paused}
    walletMinor={open && !isPaused(checkout) && wallet.data?.payPromotions ? wallet.data.balanceMinor : null} />;
  return <div className="ct-page prm-page prm-narrow">
    <BackLink href="/promote/">Promote</BackLink>
    <header className="prm-head"><h1>Your promotions</h1></header>
    <PayingNotice mine={mine.data} />
    {added && <JustAdded campaign={added} days={terms.deliveryDays} />}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {notice && <p className="mb-notice" role="status">{notice}</p>}
    {!campaigns.length && <div className="prm-empty"><h2>Nothing here yet</h2><p>When you promote a post, you can follow it here.</p><Link className="ct-button" href="/promote/">Choose a post</Link></div>}
    {unpaid.length > 0 && <section aria-labelledby="prm-unpaid"><h2 id="prm-unpaid">Waiting for you</h2>{unpaid.map(card)}</section>}
    {live.length > 0 && <section aria-labelledby="prm-live"><h2 id="prm-live">In progress</h2>{live.map(card)}</section>}
    {past.length > 0 && <section aria-labelledby="prm-past"><h2 id="prm-past">Finished</h2>{past.slice(0, 3).map(card)}{past.length > 3 && <details className="prm-details" open={past.slice(3).some(c => c.id === (saved?.id ?? left.current)) || undefined}><summary>{past.length - 3} older</summary>{past.slice(3).map(card)}</details>}</section>}
    <p><Link className="ct-text-link" href="/promote/sponsor/">Pages you sponsor</Link></p>
    <QuickQuestion placement="promote" />
  </div>;
}

/** The page after paying. It says only what the server has recorded. */
function JustAdded({ campaign, days }: { campaign: Campaign; days: number }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  if (campaign.status === "awaiting_payment" && !campaign.simulated) return <section className="prm-done"><h2 ref={heading} tabIndex={-1}>Waiting for your payment</h2><p>Your promotion is saved below. If you have already paid, this updates within a few minutes.</p></section>;
  if (isUnpaid(campaign.status)) return <section className="prm-done"><h2 ref={heading} tabIndex={-1}>One thing left: pay</h2><p>Your promotion is saved below. It goes to our team once the payment is confirmed.</p></section>;
  if (!isLive(campaign.status)) return null;
  return <section className="prm-done"><h2 ref={heading} tabIndex={-1}>{campaign.status === "active" ? "Your promotion is running" : campaign.status === "needs_review" ? "We’re checking your payment" : "Paid. We’ve got it from here"}</h2>
    {campaign.status === "in_review" && <ol className="prm-next"><li className="is-done">You paid {formatMinor(campaign.currency, campaign.budgetMinor)}{campaign.paidFromPlanCredit ? " with plan credit" : ""}</li><li>We check it</li><li>It runs for {days} days</li></ol>}
    {campaign.status === "in_review" && <p>We’ll send you a notice in Activity when it’s approved.</p>}
  </section>;
}

function PromotionCard({ campaign: c, picture, busy, step, follow, saved, returning, canChange, slow, country, walletMinor, canCard, checkAgain, paused }: { campaign: Campaign; picture?: string; busy: boolean; step: Step; follow: (campaign: Campaign, idea: Idea) => Promise<void>; saved: Saved | null; returning: boolean; canChange: boolean; /** Set while views are slow: the changes that would reach more people, perhaps none. */ slow: Idea[] | null; country: string; walletMinor: number | null; canCard: boolean; checkAgain: () => void; paused: boolean }) {
  // Several bought together share one payment, so one card can neither pay nor cancel only itself.
  const together = boughtTogether(c.note);
  const own = together === 1;
  const fromWallet = isUnpaid(c.status) && own && !c.paymentUrl && walletMinor !== null && walletMinor >= c.budgetMinor;
  // A stopped promotion is settled later like any other, but it did not simply finish.
  const status = c.status === "settled" && c.settlement?.refundReason === "suspended" ? "suspended" : c.status;
  const d = c.delivery;
  const ran = ["active", "ended", "settled", "suspended"].includes(c.status);
  const used = budgetUsed(d.spentMicros, c.budgetMinor);
  const running = c.status === "active";
  const changeLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => { if (returning && !saved) changeLink.current?.focus(); }, []);
  const payable = fromWallet || !paused && (c.status === "draft" && canCard || c.status === "awaiting_payment" && (c.simulated || Boolean(c.paymentUrl)));
  return <article className="prm-card">
    <div className="prm-card-head"><PostPicture url={picture} size="small" />
      <div><Link href={postPath(c.post.id)}><strong>{c.post.title}</strong></Link><small>{shortMoney(c.currency, c.budgetMinor)}{c.place ? ` · ${c.place.name}` : ""}{c.simulated ? " · simulated" : ""}</small></div>
      <span className={"prm-status is-" + status}>{STATUS_WORD[status] ?? "In progress"}</span></div>
    <p>{STATUS_HELP[status] ?? ""}{c.endsAt && c.status === "active" ? ` Ends ${day(c.endsAt)}.` : c.endsAt && ["ended", "settled"].includes(status) ? ` Ended ${day(c.endsAt)}.` : ""}{c.decisionReason ? ` Reason: ${c.decisionReason}` : ""}{c.settlement ? ` ${settlementText(c)}` : ""}</p>
    {ran && <>
      <dl className="prm-numbers"><div><dt>Views</dt><dd>{d.impressions.toLocaleString("en-GB")}</dd></div><div><dt>Opens</dt><dd>{d.clicks.toLocaleString("en-GB")}</dd></div>{(c.beneficiary || d.enquiries > 0) && <div><dt>Enquiries</dt><dd>{d.enquiries.toLocaleString("en-GB")}</dd></div>}{d.bookings != null && <div><dt>Bookings</dt><dd>{d.bookings.toLocaleString("en-GB")}</dd></div>}</dl>
      <p className="prm-range">{viewsSoFar(d.impressions, running, viewsText(c.budgetMinor, c.baseImpressionMicros, c.maxMultiple))}</p>
      <div className="prm-spent"><progress max={100} value={used.percent} aria-label="Budget used" aria-valuetext={used.text}>{used.text}</progress><small>{used.text[0].toUpperCase() + used.text.slice(1)} used: {formatMicros(c.currency, d.spentMicros)} of {shortMoney(c.currency, c.budgetMinor)}, {formatMinor(c.currency, c.unspentMinor)} {status === "suspended" ? "not used" : "left"}{d.reservedMicros > 0 ? `. ${formatMicros(c.currency, d.reservedMicros)} is held for a while in case recent viewers open your post` : ""}{resultsFor(c)}</small></div>
      {running && <details className="prm-details"><summary>Where people see it</summary><p>For {c.place ? `people looking at posts from ${c.place.name}` : `everyone in ${country}`}.{c.targeting.interests.length ? ` Only those into ${c.targeting.interests.join(", ")}.` : ""}{c.targeting.hours.length ? " Only at the times of day you chose." : ""}</p>{whereItShows(c.targeting.placements, c.place?.name ?? null).map(line => <p key={line}>{line}</p>)}</details>}
      {slow && canChange && <div className="prm-ideas"><h3>{running ? "Views are coming in slowly" : "There were fewer views than your budget can buy"}</h3>
        {slow.length ? <><p>Matlao counted clearly more visits for these. It costs nothing, and each button changes only what it says.</p><div className="mb-actions">{slow.map(idea => <button key={idea.kind} type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void follow(c, idea)}>{ideaText(idea)}</button>)}</div></>
          : <p>We see no change that would clearly reach more people right now. What you don’t use stays on this promotion, and you can run it for longer at no extra cost.</p>}</div>}
    </>}
    {saved && <SavedNote key={saved.at} saved={saved} />}
    <div className="mb-actions">
      {fromWallet && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "wallet", "Paid from your wallet. We’ll check it and let you know.")}>Pay {formatMinor(c.currency, c.budgetMinor)} from wallet</button>}
      {isUnpaid(c.status) && own && walletMinor !== null && walletMinor < c.budgetMinor && !canCard && <Link className="ct-button" href="/wallet/">Add money to your wallet</Link>}
      {c.status === "draft" && canCard && !paused && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "checkout", "Ready to pay. Use the button on the promotion.")}>Continue to payment</button>}
      {c.status === "awaiting_payment" && c.simulated && !paused && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "simulate", "Simulated payment recorded. No money moved.")}>{own ? `Simulate payment of ${formatMinor(c.currency, c.budgetMinor)}` : `Simulate payment for all ${together}`}</button>}
      {c.status === "awaiting_payment" && c.paymentUrl && !paused && <a className="ct-button" href={c.paymentUrl} target="_blank" rel="noopener">{own ? `Pay ${formatMinor(c.currency, c.budgetMinor)}` : `Pay for all ${together} together`}<span className="sf-sr"> (opens the payment page)</span></a>}
      {c.status === "awaiting_payment" && !c.simulated && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={checkAgain}>Check again</button>}
      {isUnpaid(c.status) && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(c, "cancel", c.status === "draft" || c.simulated ? "Cancelled. Nothing was charged." : "Cancelled. If you had already paid, we’ll check the payment and contact you.")}>{own ? "Cancel" : `Cancel all ${together}`}</button>}
      {c.canExtend && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "extend", `Running for another ${c.deliveryDays} days.`)}>Run {c.deliveryDays} more days to use the {formatMinor(c.currency, c.unspentMinor)} left</button>}
      {canChange && <Link ref={changeLink} className="ct-button ct-button-soft" href={"/promote/results/?change=" + encodeURIComponent(c.id)}>Change who sees it</Link>}
      {["settled", "declined", "cancelled"].includes(status) && !c.canExtend && <Link className="ct-button ct-button-soft" href={promoteHref(c.post.id)}>Promote again</Link>}
    </div>
    {payable && <PayRules />}
  </article>;
}

/** What the enquiries and bookings are about, and that bookings are only counted. */
function resultsFor(c: Campaign): string {
  return (c.beneficiary ? `. Enquiries count for ${c.beneficiary.offeringName}` : "") + (c.delivery.bookings != null ? ". Bookings are with you, by people who saw this promotion, and don’t use your budget." : "");
}

/** Said on the card itself and given the focus, because the button that was pressed is gone. */
function SavedNote({ saved }: { saved: Saved }) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => { note.current?.focus(); }, []);
  return <p ref={note} tabIndex={-1} className={saved.bad ? "ct-error-text" : "mb-notice"} role={saved.bad ? "alert" : "status"}>{saved.text}</p>;
}

/** What happened to the money (M-099, M-100): nothing is refunded as cash; a decline goes to the wallet. */
function settlementText(c: Campaign): string {
  const s = c.settlement!;
  if (s.refundReason === "declined") {
    if (s.refundStatus === "credited") return `${formatMinor(c.currency, s.refundMinor ?? c.budgetMinor)} went back to your ${c.paidFromPlanCredit ? "plan credit for that month" : "Matlao wallet"}.`;
    if (s.refundStatus === "none") return "Nothing was charged.";
    return s.refundStatus === "refunded" ? "Your refund was sent." : "We’re checking the payment.";
  }
  if (s.refundReason === "suspended") return "";
  if (s.refundStatus === "credited") return `The post can no longer be promoted, so the ${formatMinor(c.currency, s.refundMinor ?? 0)} left went back to your ${c.paidFromPlanCredit ? "plan credit for that month" : "Matlao wallet"}.`;
  if (c.canExtend) return "";
  return "The whole budget was used.";
}
