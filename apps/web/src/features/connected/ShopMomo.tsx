"use client";
import Link from "next/link";
import { PushOffer } from "./PushOffer";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { ShopBar } from "./ShopParts";
import CancelOrder from "./ShopCancel";
import { money, stageText, type Order } from "./shop-catalog";
import { EMPTY_DRAFT, afterPayment, cleanTransactionId, clock, isTransactionId, keepDraft, nextAsk, QUIET_MS, readDraft, readScreenshot, type Momo, type MomoDraft, type MomoStatus } from "./shop-momo";
import "./v10-shop.css";

// M-151: "Pay with MoMo on your phone". The order's own page while its money is on the way: the
// amount, the shop's account, the time left and the form for the proof. It has its own address, so
// it opens again from the orders page or after signing in, with the form as it was.
type Answer = { order: Order; momo: Momo | null };
const HEADINGS: Record<MomoStatus, string> = {
  awaiting_payment: "Send your payment", submitted: "Payment sent for checking", confirmed: "Payment confirmed", rejected: "Payment not confirmed", expired: "The time to pay ran out",
};

export default function ShopMomo() {
  return <AccountRequired preserveOnExpiry><MomoPage /></AccountRequired>;
}

function MomoPage() {
  const { session } = useSession();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { setId(new URLSearchParams(location.search).get("order") ?? ""); }, []);
  const path = id ? `/api/shop/orders/${encodeURIComponent(id)}/momo` : null;
  const read = useResource<Answer>(path, viewerScope(session));
  const [answer, setAnswer] = useState<{ order: Order; momo: Momo | null; endsAt: number; silent: boolean } | null>(null);
  const [now, setNow] = useState(0);
  /** When the page last heard from the shop, or was opened again after being hidden. */
  const heard = useRef(0);
  /** A read the shop's payment service did not answer keeps what was known, and says so. */
  const take = (next: Answer) => {
    heard.current = Date.now();
    setNow(Date.now());
    setAnswer(before => next.momo ? { order: next.order, momo: next.momo, endsAt: Date.now() + next.momo.secondsLeft * 1000, silent: false }
      : { order: next.order, momo: next.order.stage === "awaiting-payment" ? before?.momo ?? null : null, endsAt: before?.endsAt ?? 0, silent: next.order.stage === "awaiting-payment" });
  };
  useEffect(() => { if (read.data) take(read.data); }, [read.data]);

  const status = answer?.momo?.status;
  const left = answer?.momo ? Math.max(0, (answer.endsAt - now) / 1000) : 0;
  useEffect(() => {
    if (status !== "awaiting_payment") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [status]);
  const reload = read.reload;
  const waiting = answer?.order.stage === "awaiting-payment";
  useEffect(() => {
    if (!answer || !waiting) return;
    const wait = nextAsk(answer.momo?.status, answer.momo ? (answer.endsAt - Date.now()) / 1000 : 0);
    // Rescheduled by every answer; a hidden page asks again when it is looked at.
    const timer = window.setInterval(() => { if (!document.hidden) reload(); }, wait);
    const returned = () => { if (!document.hidden) { heard.current = Date.now(); setNow(Date.now()); reload(); } };
    document.addEventListener("visibilitychange", returned);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", returned); };
  }, [answer, waiting, reload]);
  // The offer stays while the page is open, also when the shop confirms before it is answered.
  const [proofSent, setProofSent] = useState(false);
  useEffect(() => { if (status === "submitted") setProofSent(true); }, [status]);
  // Nothing of a finished payment stays on the device.
  useEffect(() => { if (id && answer && (!waiting || status === "submitted")) keepDraft(id, EMPTY_DRAFT); }, [id, answer, waiting, status]);

  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // A send that seemed to fail may still have arrived: once the payment moves on, the old problem is over.
  useEffect(() => setProblem(""), [status]);
  const quiet = status === "awaiting_payment" && now - heard.current > QUIET_MS;
  async function send(step: "extend" | "proof", body?: unknown) {
    if (busy || !path) return;
    setBusy(true); setProblem("");
    try { take(await api<Answer>(`${path}/${step}`, { method: "POST", csrfToken: session!.csrfToken, body, timeoutMs: 60_000 })); }
    catch (error) { setProblem(errorText(error)); reload(); }
    finally { setBusy(false); }
  }

  /** The payment page is read again whatever the answer was: the order may have been paid or closed meanwhile. */
  async function cancel() {
    if (busy || !id) return;
    setBusy(true); setProblem("");
    try { await api(`/api/shop/orders/${encodeURIComponent(id)}/steps`, { method: "POST", csrfToken: session!.csrfToken, body: { action: "cancel" } }); heading.current?.focus(); }
    catch (error) { setProblem(errorText(error)); }
    finally { reload(); setBusy(false); }
  }

  const { order, momo } = answer ?? { order: null, momo: null };
  return <div className="ms-shop shp-shop">
    <ShopBar current="orders" />
    {id === "" ? <Missing /> : !order ? (read.error ? <Problem message={read.error} retry={reload} /> : <Loading text="Opening your payment…" />) : <section className="shp-momo">
      <header><small>Order {order.orderNumber ? `No. ${order.orderNumber}` : order.id.slice(0, 8).toUpperCase()} · {order.lines.reduce((sum, line) => sum + line.quantity, 0)} {order.lines.reduce((sum, line) => sum + line.quantity, 0) === 1 ? "item" : "items"}</small>
        <h1 ref={heading} tabIndex={-1}>{momo?.status === "rejected" && momo.cancelledBy === "shopper" ? "You cancelled this order" : momo ? HEADINGS[momo.status] : waiting ? "Your MoMo payment" : stageText(order)}</h1></header>
      <p role="status" className="shp-momo-message" data-status={momo?.status}>{momo?.message ?? (waiting ? "" : afterPayment(order))}{momo?.reason && momo.status === "rejected" ? ` Reason: ${momo.reason}` : ""}</p>
      {quiet && !answer!.silent && <p role="status" className="shp-bag-note">We can’t reach Matlao just now. Check your connection. What you typed is kept, and we keep trying.</p>}
      {answer!.silent && <p role="status" className="shp-bag-note">The payment service isn’t answering just now. We keep trying. {momo ? "" : "Please don’t send money until the account shows here."}</p>}
      {waiting && momo?.status === "awaiting_payment" && <>
        <Countdown left={left} canExtend={momo.canExtend && left > 0} extended={momo.extended} busy={busy} extend={() => void send("extend")} />
        <PayTo momo={momo} />
        <ProofForm key={order.id} id={order.id} busy={busy} closed={left <= 0} problem={problem} send={body => void send("proof", body)} />
        {momo.canCancel ? <div><p className="ms-fine">Changed your mind? Cancel only if you haven’t sent any money.</p><CancelOrder busy={busy} cancel={() => void cancel()} /></div>
          : <p className="ms-fine">Changed your mind? Don’t send any money. The order closes by itself when the time runs out, and your items go back in your bag.</p>}
      </>}
      {momo?.status !== "awaiting_payment" && problem && <p role="alert" className="shp-bag-note">{problem}</p>}
      {momo?.status === "submitted" && <p>You can close this page. We’ll send you a notification as soon as the shop has checked it.</p>}
      {proofSent && (status === "submitted" || status === "confirmed") && <PushOffer about="order" />}
      {momo?.status !== "awaiting_payment" && <p className="shp-momo-next">
        <Link className="ms-primary" href="/shop/orders/">See your orders</Link>
        {(momo?.status === "expired" || (momo?.status === "rejected" && momo.cancelledBy === "shopper") || (!momo && order.stage === "cancelled" && !order.momoExpiresAt)) && <Link className="shp-quiet" href="/shop/bag/">Open your bag</Link>}
        <Link className="shp-quiet" href="/help/contact/">Contact us</Link>
      </p>}
    </section>}
  </div>;
}

function Missing() {
  return <div className="shp-empty"><h1>No order to pay here</h1><p>Open the order from your orders page to see how to pay it.</p><Link className="ms-primary" href="/shop/orders/">See your orders</Link></div>;
}

function Countdown({ left, canExtend, extended, busy, extend }: { left: number; canExtend: boolean; extended: boolean; busy: boolean; extend: () => void }) {
  return <div className="shp-momo-time" data-short={left <= 300}>
    <p><strong role="timer">{clock(left)}</strong> <span>{left > 0 ? "left to pay. Your items are kept for you until then." : "Time is up. We’re closing this order. If you already sent money, contact us with the transaction ID."}</span></p>
    <div role="status">{canExtend && <><span>Need more time? You can add 15 minutes once.</span> <button type="button" className="shp-quiet" disabled={busy} onClick={extend}>Add 15 minutes</button></>}{extended && left > 0 && <span>15 minutes were added. The time can’t be extended again.</span>}</div>
  </div>;
}

function PayTo({ momo }: { momo: Momo }) {
  const [said, setSaid] = useState("");
  async function copy(what: string, value: string) {
    try { await navigator.clipboard.writeText(value); setSaid(`${what} copied.`); }
    catch { setSaid(`Copying isn’t allowed here. Press and hold the ${what.toLowerCase()} to copy it.`); }
  }
  return <div className="shp-momo-pay">
    <h2>1. Send the money</h2>
    <dl>
      <div><dt>Amount</dt><dd><strong>{money(momo.amount, momo.currency)}</strong> <button type="button" className="ms-linkish" aria-label="Copy the amount" onClick={() => void copy("Amount", momo.amount.toFixed(2))}>Copy</button></dd></div>
      {momo.account && <>
        <div><dt>MoMo number</dt><dd><strong>{momo.account.number}</strong> <button type="button" className="ms-linkish" aria-label="Copy the MoMo number" onClick={() => void copy("Number", momo.account!.number)}>Copy</button></dd></div>
        <div><dt>Account name</dt><dd><strong>{momo.account.name}</strong></dd></div>
        <div><dt>Network</dt><dd>{momo.account.network}</dd></div>
      </>}
    </dl>
    <p><strong>Check the name before you approve.</strong> Send the exact amount in one payment.</p>
    <p role="status" className="ms-fine">{said}</p>
  </div>;
}

function ProofForm({ id, busy, closed, problem, send }: { id: string; busy: boolean; closed: boolean; problem: string; send: (body: unknown) => void }) {
  const [draft, setDraft] = useState<MomoDraft>(EMPTY_DRAFT);
  const [picture, setPicture] = useState("");
  const [reading, setReading] = useState(false);
  const [checked, setChecked] = useState(false);
  const idField = useRef<HTMLInputElement>(null);
  const fileField = useRef<HTMLInputElement>(null);
  useEffect(() => { setDraft(readDraft(id)); }, [id]);
  const change = (next: Partial<MomoDraft>) => setDraft(current => { const kept = { ...current, ...next }; keepDraft(id, kept); return kept; });
  async function choose(file: File | undefined) {
    if (!file) return;
    setReading(true); setPicture("");
    try { change({ screenshot: await readScreenshot(file), name: file.name.slice(0, 80) }); }
    catch (error) { setPicture(errorText(error)); }
    finally { setReading(false); if (fileField.current) fileField.current.value = ""; }
  }
  const idProblem = checked && !isTransactionId(draft.transactionId) ? "Enter the transaction ID from your MoMo message: at least 6 letters or numbers." : "";
  const pictureProblem = picture || (checked && !draft.screenshot && !reading ? "Add a screenshot of the payment." : "");
  function submit(event: FormEvent) {
    event.preventDefault(); setChecked(true);
    if (!isTransactionId(draft.transactionId)) { idField.current?.focus(); return; }
    if (!draft.screenshot) { fileField.current?.focus(); return; }
    send({ transactionId: cleanTransactionId(draft.transactionId), screenshot: draft.screenshot });
  }
  return <form className="shp-momo-proof" onSubmit={submit} noValidate>
    <h2>2. Add your proof</h2>
    <label>Transaction ID
      <input ref={idField} required value={draft.transactionId} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={Boolean(idProblem)} aria-describedby={idProblem ? "shp-momo-id" : undefined} onChange={event => change({ transactionId: event.target.value })} />
      {idProblem && <small id="shp-momo-id" className="shp-line-issue">{idProblem}</small>}
    </label>
    <div className="shp-momo-shot">
      {draft.screenshot && <img src={draft.screenshot} alt="The screenshot you chose" />}
      <label>Screenshot of the payment
        <input ref={fileField} type="file" accept="image/*" disabled={reading} aria-invalid={Boolean(pictureProblem)} aria-describedby="shp-momo-shot" onChange={event => void choose(event.target.files?.[0])} />
        <small id="shp-momo-shot" role="status" className={pictureProblem ? "shp-line-issue" : "ms-fine"}>{pictureProblem || (reading ? "Preparing your picture…" : draft.screenshot ? `${draft.name || "Your picture"} is ready. Choose again to replace it.` : "")}</small>
      </label>
    </div>
    <h2>3. Tell the shop</h2>
    {problem && <p role="alert" className="shp-bag-note">{problem}</p>}
    <button type="submit" className="ms-primary" disabled={busy || reading || closed}>{busy ? "Sending…" : "I have made payment"}</button>
    <details className="shp-momo-help"><summary>More help</summary>
      <p>The transaction ID is in the message your network sends after the payment.</p>
      <p>Only the shop sees your screenshot. It uses it to find your payment.</p>
      <p>The shop packs your order once it has checked the payment. We tell you here.</p>
      <p>Paid the wrong amount, or something else went wrong? <Link href="/help/contact/">Contact Matlao</Link> with the transaction ID.</p>
    </details>
  </form>;
}
