"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import "./v10-promote.css";

// Matlao wallet (M-100). Credit for plans and promotions. Top-ups go through Matlao's
// WooCommerce checkout (a labelled simulated payment on staging); the balance changes only
// once the server has read the payment back. Nothing here is withdrawn or refunded.
type Entry = { id: string; kind: string; label: string; amountMinor: number; currency: string; simulated: boolean; note: string | null; createdAt: string };
type TopUp = { id: string; amountMinor: number; currency: string; status: string; simulated: boolean; paymentUrl: string | null; note: string | null; createdAt: string };
export type WalletView = {
  enabled: boolean; currency: string; balanceMinor: number; simulatedMinor: number; canTopUp: boolean; canSpend: boolean;
  topUp: { available: boolean; reason: string | null; simulated: boolean; minimumMinor: number; maximumMinor: number; maximumBalanceMinor: number; presetsMinor: number[] };
  payPlans: boolean; payPromotions: boolean; rules: string[]; entries: Entry[]; pending: TopUp[];
};

export function walletMoney(currency: string, minor: number): string {
  const sign = minor < 0 ? "−" : "";
  const abs = Math.abs(minor);
  return `${sign}${currency} ${Math.floor(abs / 100).toLocaleString("en-GB")}.${String(abs % 100).padStart(2, "0")}`;
}

export default function Wallet() {
  return <AccountRequired><WalletContent /></AccountRequired>;
}

function WalletContent() {
  const { session } = useSession();
  const view = useResource<WalletView>(session ? "/api/wallet" : null, viewerScope(session));
  const [amount, setAmount] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const data = view.data;
  if (view.error) return <div className="ct-page"><Problem message={view.error} retry={view.reload} /></div>;
  if (!data || !session) return <div className="ct-page"><Loading text="Opening your wallet…" /></div>;

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true); setIssue(""); setNotice("");
    try { await fn(); setNotice(done); view.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const t = data.topUp;
  const startTopUp = () => run(async () => {
    const top = await api<TopUp>("/api/wallet/top-ups", { method: "POST", csrfToken: session.csrfToken, body: { amount, acceptRules: accepted } });
    setAmount(""); setAccepted(false);
    if (top.paymentUrl) window.open(top.paymentUrl, "_blank", "noopener");
  }, t.simulated ? "Top-up ready. Simulate the payment below." : "Your checkout opened in a new tab. Your balance updates once the payment is confirmed.");
  const step = (top: TopUp, action: "simulate" | "cancel", done: string) => run(() => api(`/api/wallet/top-ups/${encodeURIComponent(top.id)}${action === "simulate" ? "/simulate" : ""}`, { method: action === "simulate" ? "POST" : "DELETE", csrfToken: session.csrfToken }), done);

  return <div className="ct-page mb-page wl-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Account</span><h1>Wallet</h1><p>Credit for Matlao plans and promotions.</p></div></header>
    <nav aria-label="Payments" className="pr-links"><Link href="/plans/">Membership</Link><Link href="/promote/">Promotions</Link><Link href="/wallet/" aria-current="page">Wallet</Link><Link href="/account/">Account</Link></nav>
    {t.simulated && <p className="mb-test" role="note">Staging preview: top-ups here are simulated and recorded on the server. No money moves, and production never offers this.</p>}
    {!data.enabled && <p className="mb-test" role="note">The wallet is paused by Matlao. Your balance is kept.</p>}

    <section className="mb-card wl-balance" aria-labelledby="wl-balance">
      <span className="ct-eyebrow" id="wl-balance">Balance</span>
      <strong className="wl-amount">{walletMoney(data.currency, data.balanceMinor)}</strong>
      {data.simulatedMinor > 0 && <small className="mb-fine">{walletMoney(data.currency, data.simulatedMinor)} of this is simulated staging money.</small>}
      <div className="mb-actions">
        {data.payPlans && <Link className="ct-button ct-button-soft" href="/plans/">Pay for a plan</Link>}
        {data.payPromotions && <Link className="ct-button ct-button-soft" href="/promote/">Promote a post</Link>}{data.payPromotions && <Link className="ct-button ct-button-soft" href="/promote/#several">Promote several at once</Link>}
      </div>
    </section>

    <section className="mb-card" aria-labelledby="wl-top-up">
      <h2 id="wl-top-up">Top up</h2>
      {!t.available ? <p className="ct-muted">{t.reason}</p> : <form onSubmit={event => { event.preventDefault(); void startTopUp(); }} className="wl-form">
        <div className="wl-presets" role="group" aria-label="Amount">
          {t.presetsMinor.map(p => <button key={p} type="button" className={`ct-chip${amount === String(p / 100) ? " is-active" : ""}`} aria-pressed={amount === String(p / 100)} onClick={() => setAmount(String(p / 100))}>{walletMoney(data.currency, p)}</button>)}
        </div>
        <label className="ct-field">Amount ({data.currency})
          <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder={`${t.minimumMinor / 100}–${t.maximumMinor / 100}`} />
          <small className="ap-hint">Between {walletMoney(data.currency, t.minimumMinor)} and {walletMoney(data.currency, t.maximumMinor)}. A wallet holds up to {walletMoney(data.currency, t.maximumBalanceMinor)}.</small>
        </label>
        <div className="mb-model wl-rules" role="note">
          <strong>Before you top up</strong>
          <ul>{data.rules.map(rule => <li key={rule}>{rule}</li>)}</ul>
        </div>
        <label className="wl-accept"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> I understand that this money can’t be withdrawn or refunded.</label>
        <button type="submit" className="ct-button" disabled={busy || !accepted || !amount.trim()}>{busy ? "Working…" : t.simulated ? "Top up (simulated)" : "Top up by card or mobile money"}</button>
      </form>}
      {data.pending.map(top => <div key={top.id} className="wl-pending">
        <p><strong>{walletMoney(top.currency, top.amountMinor)}</strong> · {top.status === "needs_review" ? "Staff are checking this payment." : top.simulated ? "Waiting for the simulated payment." : "Waiting for your payment."}</p>
        <div className="mb-actions">
          {top.status === "awaiting_payment" && top.simulated && <button type="button" className="ct-button" disabled={busy} onClick={() => void step(top, "simulate", "Simulated payment recorded. No money moved.")}>Simulate payment of {walletMoney(top.currency, top.amountMinor)}</button>}
          {top.paymentUrl && <a className="ct-button" href={top.paymentUrl} target="_blank" rel="noopener">Open checkout</a>}
          {top.status !== "needs_review" && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(top, "cancel", "Top-up cancelled. Nothing was charged.")}>Cancel</button>}
        </div>
      </div>)}
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      {notice && <p className="mb-notice" role="status">{notice}</p>}
    </section>

    <section className="mb-card" aria-labelledby="wl-history">
      <h2 id="wl-history">History</h2>
      {!data.entries.length ? <p className="ct-muted">Nothing yet.</p> : <ul className="wl-history">
        {data.entries.map(entry => <li key={entry.id}>
          <div><strong>{entry.label}</strong><small>{new Date(entry.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}{entry.note ? ` · ${entry.note}` : ""}{entry.simulated ? " · simulated" : ""}</small></div>
          <span className={entry.amountMinor < 0 ? "wl-out" : "wl-in"}>{entry.amountMinor > 0 ? "+" : ""}{walletMoney(entry.currency, entry.amountMinor)}</span>
        </li>)}
      </ul>}
    </section>
  </div>;
}
