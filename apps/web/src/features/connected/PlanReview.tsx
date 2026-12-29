"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { ALLOWANCE_LABEL, changeValue, confirmLabel, declineLabel, failure, lookFailure, partText, planDate, planMoney, priceText, reviewTitle, whenText, type Agreed, type PlanChange, type PlanReview, type PlanSide, type Reviewed } from "./plan-review";

// Shown before every plan change (M-190): what you get, what you give up, what it costs and
// when. The server makes the review and accepts the change only as it was shown here.

/** What confirming led to. `pay` means nothing has changed yet: the member still has to pay. */
export type ReviewResult = { kind: "done" | "pay" | "none"; message: string; paymentUrl?: string | null };
/** `at` is when this browser received it: an old one is asked for again when the review opens. */
export type LoadedReview = Reviewed & { at: number };
const OLD = 10 * 60_000;
const GAINS_SHOWN = 6;

type Props = {
  /** Null when the page has not asked yet: the review asks as it opens. */
  initial: LoadedReview | null;
  /** Asks for the review again. A message means there is nothing left to confirm. */
  load: () => Promise<Reviewed | { message: string }>;
  /** `paying` is false for a change with nothing to pay, such as cancelling. */
  send: (agreed: Agreed, fromWallet: boolean, paying: boolean) => Promise<ReviewResult>;
  onClose: () => void;
  /** The wallet, when it may pay for this. */
  wallet?: { balance: string; enough: boolean } | null;
  /** Why card and Mobile Money are closed, or null when they are open. */
  cardClosed?: string | null;
  /** What happens after confirming a payment by card or Mobile Money. */
  payNote?: string;
  /** Shown above the buttons when there is something to pay, such as the receipt name. */
  children?: ReactNode;
  ready?: boolean;
  warning?: ReactNode;
};

export default function PlanReviewDialog({ initial, load, send, onClose, wallet, cardClosed = null, payNote, children, ready = true, warning }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [current, setCurrent] = useState<Reviewed | null>(() => initial && Date.now() - initial.at < OLD ? initial : null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [fromWallet, setFromWallet] = useState(Boolean(cardClosed && wallet?.enough));

  async function refresh() {
    setCurrent(null);
    try {
      const fresh = await load();
      if ("review" in fresh) setCurrent(fresh); else { setIssue(""); setResult({ kind: "none", message: fresh.message }); }
    } catch (error) { setIssue(lookFailure(error)); }
  }
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    heading.current?.focus();
    if (!current) void refresh();
    // Closing before it leaves the page gives the focus back to the button that opened it.
    return () => element?.close();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Before the new words are drawn: the scrolling that comes with it must not move a button away from under a finger.
  useLayoutEffect(() => { heading.current?.focus(); }, [result, current]);

  async function press() {
    if (!current || busy) return;
    setBusy(true); setIssue("");
    try { setResult(await send(current.agreed, paying && fromWallet, paying)); }
    catch (error) {
      const failed = failure(error);
      setIssue(failed.text);
      // Anything else may have moved: show the change as it is now, under the reason.
      if (!failed.again) await refresh();
    } finally { setBusy(false); }
  }

  const review = current?.review;
  const paying = Boolean(review?.payNow && review.payNow.amount > 0);
  const closed = paying && !fromWallet ? cardClosed : null;
  const leaving = review?.type === "cancel" || review?.type === "downgrade";
  const title = result ? (result.kind === "pay" ? "One step left: your payment" : result.kind === "none" ? "There is nothing to change" : "All set") : review ? reviewTitle(review) : issue ? "We could not open this change" : "Checking your change…";

  return <dialog ref={dialog} className="ct-dialog mb-review" aria-labelledby="mb-review-title" onCancel={event => { if (busy) event.preventDefault(); }} onClose={onClose}>
    <div className="mb-review-body">
      <h2 id="mb-review-title" ref={heading} tabIndex={-1}>{title}</h2>
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      {result ? <p role="status">{result.message}</p> : review && current ? <>
        <p className="mb-review-when">{whenText(review)}</p>
        {review.type !== "keep" && review.type !== "renew" && <div className="mb-review-sides">
          <Side name="Now" side={review.from} review={review} />
          <Icon name="next" size={20} />
          <Side name={review.starts === "date" || review.starts === "date_and_payment" ? "Then" : "New"} side={review.to} review={review} />
        </div>}
        {leaving ? <><Losses review={review} effects={current.effects} /><Gains rows={review.gains} /></> : <><Gains rows={review.gains} /><Losses review={review} effects={current.effects} /></>}
        <Cost review={review} />
        {warning}
        {paying && wallet && <fieldset className="mb-review-pay" disabled={busy}><legend>Pay with</legend>
          <label><input type="radio" name="mb-review-pay" checked={!fromWallet} disabled={Boolean(cardClosed)} onChange={() => setFromWallet(false)} /><span>Card or Mobile Money</span></label>
          <label><input type="radio" name="mb-review-pay" checked={fromWallet} disabled={!wallet.enough} onChange={() => setFromWallet(true)} /><span>Matlao wallet<small>{wallet.balance}{wallet.enough ? "" : ", not enough for this"}</small></span></label>
        </fieldset>}
        {closed ? <p className="ct-muted">{closed}</p> : paying && !fromWallet && children}
      </> : !issue && <p className="ct-muted" role="status">Asking Matlao for the current price and limits…</p>}
    </div>
    <div className="mb-review-actions">
      {result ? <>
        {result.paymentUrl && <a className="ct-button" href={result.paymentUrl} target="_blank" rel="noopener">Open checkout</a>}
        <button type="button" className={result.paymentUrl ? "ct-button ct-button-soft" : "ct-button"} onClick={() => dialog.current?.close()}>{result.kind === "pay" && !result.paymentUrl ? "See the payment" : "Close"}</button>
      </> : review ? <>
        {!closed && <button type="button" className="ct-button" onClick={() => void press()} disabled={busy || (paying && !fromWallet && !ready)}>{busy ? "Working…" : confirmLabel(review, fromWallet)}</button>}
        <button type="button" className="ct-button ct-button-soft" onClick={() => dialog.current?.close()} disabled={busy}>{declineLabel(review)}</button>
        {paying && !fromWallet && !closed && payNote && <small>{payNote}</small>}
      </> : <>
        {issue && <button type="button" className="ct-button" onClick={() => { setIssue(""); void refresh(); }}>Try again</button>}
        <button type="button" className="ct-button ct-button-soft" onClick={() => dialog.current?.close()}>Close</button>
      </>}
    </div>
  </dialog>;
}

function Side({ name, side, review }: { name: string; side: PlanSide; review: PlanReview }) {
  return <div>
    <small>{name}</small>
    <strong>{side.plan}</strong>
    <span>{side.setByStaff ? "Given by Matlao" : side.price === null ? null : side.price.amount === 0 ? planMoney(review.shownCurrency, 0) : `${priceText(review, side.price, false)} ${side.per ?? ""}`}</span>
  </div>;
}

function Rows({ rows }: { rows: PlanChange[] }) {
  return <ul className="mb-review-rows">{rows.map(row => <li key={row.key}>
    <span>{ALLOWANCE_LABEL[row.key] ?? row.label}</span>
    {row.kind === "feature" ? <span><Icon name={row.to ? "check" : "x"} size={16} /><span className="sf-sr">{row.to ? "Included" : "No longer included"}</span></span>
      : <span><span className="sf-sr">from </span>{changeValue(row, row.from)} <span aria-hidden="true">→</span><span className="sf-sr">to</span> <strong>{changeValue(row, row.to)}</strong></span>}
  </li>)}</ul>;
}

function Gains({ rows }: { rows: PlanChange[] }) {
  if (!rows.length) return null;
  // Good news may be folded away. What you give up never is.
  const more = rows.length > GAINS_SHOWN + 1 ? rows.slice(GAINS_SHOWN) : [];
  return <section><h3>What you get</h3>
    <Rows rows={more.length ? rows.slice(0, GAINS_SHOWN) : rows} />
    {more.length > 0 && <details><summary>And {more.length} more</summary><Rows rows={more} /></details>}
  </section>;
}

function Losses({ review, effects }: { review: PlanReview; effects: string[] }) {
  if (!review.losses.length) return effects.length ? <section>{effects.map(line => <p key={line}>{line}</p>)}</section> : null;
  // What the member already has comes first: it matters more to them than the full list of limits.
  return <>
    <section className="mb-review-yours"><h3>What happens to what you have</h3>
      <ul>
        <li><strong>Changing your plan deletes nothing.</strong> Your posts, followers and files stay.</li>
        {effects.map(line => <li key={line}>{line}</li>)}
        {review.keepUntil && <li>If you do not take a paid plan again, things only {review.from.plan} allowed can be removed from {planDate(review.keepUntil)}. You see the list and a date before anything goes.</li>}
      </ul>
    </section>
    <section><h3>What you give up</h3><Rows rows={review.losses} /></section>
  </>;
}

function Cost({ review }: { review: PlanReview }) {
  const { payNow, nextPayment, overYear, covers, replaces, to } = review;
  const part = partText(review);
  const saving = overYear ? overYear.from.shown - overYear.to.shown : 0;
  return <section><h3>What it costs</h3>
    <dl className="mb-rows">
      <div><dt>To pay now</dt><dd>{payNow && payNow.amount > 0 ? priceText(review, payNow) : "Nothing"}</dd></div>
      {payNow && covers && <div><dt>{payNow.amount > 0 ? "Pays for" : "Free until"}</dt><dd>{payNow.amount > 0 && `${planDate(covers.from)} to `}{planDate(covers.to)}</dd></div>}
      {nextPayment ? <div><dt>Next payment</dt><dd>{planDate(nextPayment.at)}<br />{priceText(review, nextPayment.price)} {to.per}</dd></div>
        : review.type === "cancel" && <div><dt>Next payment</dt><dd>None</dd></div>}
      {overYear && <><div><dt>A year as you pay now</dt><dd>{priceText(review, overYear.from, false)}</dd></div>
        <div><dt>A year after the change</dt><dd>{priceText(review, overYear.to, false)}{saving !== 0 && <><br />{priceText(review, { amount: Math.abs(saving), shown: Math.abs(saving) }, false)} {saving > 0 ? "less" : "more"}</>}</dd></div></>}
    </dl>
    {part && <p>{part}</p>}
    {payNow && payNow.amount > 0 && <p>Matlao adds no tax or fees to this amount.{review.shownCurrency === review.currency ? "" : " Your bank converts it, so your statement may differ slightly."}</p>}
    {review.type !== "cancel" && <p>{nextPayment ? `Nothing is taken from you automatically. We remind you before each payment. If you do not pay within ${review.graceDays} days after the date, your account moves to Free.` : payNow && "Nothing renews by itself."}</p>}
    {replaces.scheduled && review.type !== "keep" && <p>This replaces the change to {replaces.scheduled.plan} you had planned.</p>}
    {replaces.payment && <p>This closes your unpaid {replaces.payment.plan} payment of {priceText(review, replaces.payment.price)}. Do not pay it on an old page.</p>}
  </section>;
}
