"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { postPath } from "./mode";
import { STATUS_WORD, boughtTogether, isLive, isPaused, isUnpaid, promoteHref, shortMoney } from "./promote-plan";
import { BackLink, PayRules, PayingNotice, PostPicture, usePostPictures, type Campaign, type Mine, type WalletBrief } from "./promote-shared";
import { MICROS_PER_MINOR, STATUS_HELP, formatMicros, formatMinor } from "./promotion-rules";
import { QuickQuestion } from "./QuickQuestion";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { viewerScope } from "./social-scope";

// Your promotions (M-148): what needs doing, what is running and what is finished, in that order.
export default function PromoteResults() { return <AccountRequired><Results /></AccountRequired>; }

const day = (value: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", timeZone: "Africa/Accra" }).format(new Date(value));
type Step = (campaign: Campaign, action: string, done: string) => Promise<void>;

function Results() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const fresh = useSearchParams().get("new");
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, scope);
  const pictures = usePostPictures(Boolean(session), scope);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const working = useRef(false);
  const unpaid = mine.data?.campaigns.filter(c => isUnpaid(c.status)) ?? [];
  // The balance is only needed when something is waiting to be paid for.
  const wallet = useResource<WalletBrief>(session && unpaid.length ? "/api/wallet" : null, scope);
  if (mine.error) return <div className="ct-page"><Problem message={mine.error} retry={mine.reload} /></div>;
  if (!mine.data || !session) return <div className="ct-page"><Loading text="Opening your promotions…" /></div>;
  const { campaigns, terms, checkout } = mine.data;
  const open = terms.basePriceApproved || checkout.simulated;
  const paused = isPaused(checkout.reason);
  const step: Step = async (campaign, action, done) => {
    if (working.current) return;
    working.current = true; setBusy(true); setIssue(""); setNotice("");
    try { await api(`/api/promotions/${encodeURIComponent(campaign.id)}/${action}`, { method: "POST", csrfToken: session.csrfToken }); setNotice(done); }
    catch (error) { setIssue(errorText(error)); }
    finally { working.current = false; setBusy(false); mine.reload(); wallet.reload(); }
  };
  const live = campaigns.filter(c => isLive(c.status));
  const past = campaigns.filter(c => !isUnpaid(c.status) && !isLive(c.status));
  const added = campaigns.find(c => c.id === fresh);
  const card = (c: Campaign) => <PromotionCard key={c.id} campaign={c} picture={pictures[c.post.id]} busy={busy} step={step} canCard={!checkout.reason} checkAgain={mine.reload} paused={paused}
    walletMinor={open && !paused && wallet.data?.payPromotions ? wallet.data.balanceMinor : null} />;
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
    {past.length > 0 && <section aria-labelledby="prm-past"><h2 id="prm-past">Finished</h2>{past.slice(0, 3).map(card)}{past.length > 3 && <details className="prm-details"><summary>{past.length - 3} older</summary>{past.slice(3).map(card)}</details>}</section>}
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

function PromotionCard({ campaign: c, picture, busy, step, walletMinor, canCard, checkAgain, paused }: { campaign: Campaign; picture?: string; busy: boolean; step: Step; walletMinor: number | null; canCard: boolean; checkAgain: () => void; paused: boolean }) {
  // Several bought together share one payment, so one card can neither pay nor cancel only itself.
  const together = boughtTogether(c.note);
  const own = together === 1;
  const fromWallet = isUnpaid(c.status) && own && !c.paymentUrl && walletMinor !== null && walletMinor >= c.budgetMinor;
  // A stopped promotion is settled later like any other, but it did not simply finish.
  const status = c.status === "settled" && c.settlement?.refundReason === "suspended" ? "suspended" : c.status;
  const d = c.delivery;
  const ran = ["active", "ended", "settled", "suspended"].includes(c.status);
  const used = Math.min(100, Math.round(d.spentMicros / (c.budgetMinor * MICROS_PER_MINOR) * 100));
  const payable = fromWallet || !paused && (c.status === "draft" && canCard || c.status === "awaiting_payment" && (c.simulated || Boolean(c.paymentUrl)));
  return <article className="prm-card">
    <div className="prm-card-head"><PostPicture url={picture} size="small" />
      <div><Link href={postPath(c.post.id)}><strong>{c.post.title}</strong></Link><small>{shortMoney(c.currency, c.budgetMinor)}{c.place ? ` · ${c.place.name}` : ""}{c.simulated ? " · simulated" : ""}</small></div>
      <span className={"prm-status is-" + status}>{STATUS_WORD[status] ?? "In progress"}</span></div>
    <p>{STATUS_HELP[status] ?? ""}{c.endsAt && c.status === "active" ? ` Ends ${day(c.endsAt)}.` : c.endsAt && ["ended", "settled"].includes(status) ? ` Ended ${day(c.endsAt)}.` : ""}{c.decisionReason ? ` Reason: ${c.decisionReason}` : ""}{c.settlement ? ` ${settlementText(c)}` : ""}</p>
    {ran && <>
      <dl className="prm-numbers"><div><dt>Views</dt><dd>{d.impressions.toLocaleString("en-GB")}</dd></div><div><dt>Opens</dt><dd>{d.clicks.toLocaleString("en-GB")}</dd></div>{(c.beneficiary || d.enquiries > 0) && <div><dt>Enquiries</dt><dd>{d.enquiries.toLocaleString("en-GB")}</dd></div>}</dl>
      <div className="prm-spent"><progress max={100} value={used} aria-label="Budget used">{used}%</progress><small>{formatMicros(c.currency, d.spentMicros)} of {shortMoney(c.currency, c.budgetMinor)} used, {formatMinor(c.currency, c.unspentMinor)} {status === "suspended" ? "not used" : "left"}{d.reservedMicros > 0 ? `. ${formatMicros(c.currency, d.reservedMicros)} is held for a while in case recent viewers open your post` : ""}{c.beneficiary ? `. Enquiries count for ${c.beneficiary.offeringName}` : ""}</small></div>
    </>}
    <div className="mb-actions">
      {fromWallet && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "wallet", "Paid from your wallet. We’ll check it and let you know.")}>Pay {formatMinor(c.currency, c.budgetMinor)} from wallet</button>}
      {isUnpaid(c.status) && own && walletMinor !== null && walletMinor < c.budgetMinor && !canCard && <Link className="ct-button" href="/wallet/">Add money to your wallet</Link>}
      {c.status === "draft" && canCard && !paused && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "checkout", "Ready to pay. Use the button on the promotion.")}>Continue to payment</button>}
      {c.status === "awaiting_payment" && c.simulated && !paused && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "simulate", "Simulated payment recorded. No money moved.")}>{own ? `Simulate payment of ${formatMinor(c.currency, c.budgetMinor)}` : `Simulate payment for all ${together}`}</button>}
      {c.status === "awaiting_payment" && c.paymentUrl && !paused && <a className="ct-button" href={c.paymentUrl} target="_blank" rel="noopener">{own ? `Pay ${formatMinor(c.currency, c.budgetMinor)}` : `Pay for all ${together} together`}<span className="sf-sr"> (opens the payment page)</span></a>}
      {c.status === "awaiting_payment" && !c.simulated && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={checkAgain}>Check again</button>}
      {isUnpaid(c.status) && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(c, "cancel", c.status === "draft" || c.simulated ? "Cancelled. Nothing was charged." : "Cancelled. If you had already paid, we’ll check the payment and contact you.")}>{own ? "Cancel" : `Cancel all ${together}`}</button>}
      {c.canExtend && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(c, "extend", `Running for another ${c.deliveryDays} days.`)}>Run {c.deliveryDays} more days to use the {formatMinor(c.currency, c.unspentMinor)} left</button>}
      {["settled", "declined", "cancelled"].includes(status) && !c.canExtend && <Link className="ct-button ct-button-soft" href={promoteHref(c.post.id)}>Promote again</Link>}
    </div>
    {payable && <PayRules />}
  </article>;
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
