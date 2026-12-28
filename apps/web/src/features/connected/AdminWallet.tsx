"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { walletMoney } from "./Wallet";

// Admin > Wallet (M-100): what members hold (money Matlao owes as service, not income),
// top-ups waiting for staff, corrections with a reason, and the wallet's own settings.
type Settings = { enabled: boolean; currency: string; minimumTopUpMinor: number; maximumTopUpMinor: number; maximumBalanceMinor: number; presetsMinor: number[]; payPlans: boolean; payPromotions: boolean; giveUpToDelete?: boolean };
type View = {
  settings: Settings; updated: { by: string | null; at: string } | null;
  topUp: { reason: string | null; simulated: boolean; mode: string };
  totals: { currency: string; simulated: boolean; accounts: number; balanceMinor: number; toppedUpMinor: number; spentMinor: number; otherMinor: number }[];
  recent: { id: string; account: { id: string; displayName: string }; kind: string; label: string; amountMinor: number; currency: string; simulated: boolean; note: string | null; createdAt: string }[];
  review: { id: string; account: { id: string; displayName: string }; amountMinor: number; currency: string; status: string; note: string | null; wooOrderId: number | null; medusaOrder?: number | null; createdAt: string }[];
};

const major = (minor: number) => (minor / 100).toFixed(2);
const toMinor = (text: string) => { const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text.trim()); return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null; };

export default function AdminWallet() {
  return <AccountRequired><AdminWalletContent /></AccountRequired>;
}

function AdminWalletContent() {
  const { session } = useSession();
  const allowed = hasDuty(session, "wallet.view");
  const admin = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/wallet" : null, viewerScope(session));
  const [draft, setDraft] = useState<Record<string, string | boolean> | null>(null);
  const [adjust, setAdjust] = useState({ accountId: "", amount: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const s = result.data?.settings;
    if (!s) return;
    setDraft({ enabled: s.enabled, payPlans: s.payPlans, payPromotions: s.payPromotions, giveUpToDelete: s.giveUpToDelete === true, currency: s.currency, minimum: major(s.minimumTopUpMinor), maximum: major(s.maximumTopUpMinor), balance: major(s.maximumBalanceMinor), presets: s.presetsMinor.map(major).join(", ") });
  }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  const view = result.data;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening the wallet…" /></div>;

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); return true; }
    catch (error) { setIssue(errorText(error)); return false; }
    finally { setBusy(false); }
  }
  function save() {
    const d = draft!;
    const minimum = toMinor(String(d.minimum)), maximum = toMinor(String(d.maximum)), balance = toMinor(String(d.balance));
    const presets = String(d.presets).split(",").map(p => p.trim()).filter(Boolean).map(toMinor);
    if (minimum === null || maximum === null || balance === null || presets.some(p => p === null)) { setIssue("Enter amounts as plain numbers, for example 5.00."); return; }
    void run("/api/admin/wallet/settings", "PUT", { enabled: d.enabled, payPlans: d.payPlans, payPromotions: d.payPromotions, giveUpToDelete: d.giveUpToDelete, currency: String(d.currency).trim().toUpperCase(),
      minimumTopUpMinor: minimum, maximumTopUpMinor: maximum, maximumBalanceMinor: balance, presetsMinor: presets }, "Wallet settings saved.");
  }
  const field = (key: string, label: string, hint?: string) => <label className="ct-field" key={key}>{label}<input value={String(draft[key])} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />{hint && <small className="ap-hint">{hint}</small>}</label>;
  const toggle = (key: string, label: string) => <label className="ap-switch"><input type="checkbox" checked={draft[key] === true} onChange={event => setDraft({ ...draft, [key]: event.target.checked })} /> {label}</label>;

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin settings</span><h1>Wallet</h1>
      <p>Member credit for plans and promotions. It cannot be withdrawn, sent to others or spent in the shop, and it is not refunded. Balances are money Matlao owes as service; count income when it is spent.</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}

    <section className="ap-section"><h2>Balances</h2>
      <dl className="ap-facts"><div><dt>Top-ups</dt><dd>{view.topUp.simulated ? "Simulated (staging only)" : view.topUp.reason ?? `Open (${view.topUp.mode})`}</dd></div></dl>
      {view.totals.length === 0 ? <p className="ct-muted">No wallet activity yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Money</th><th scope="col">Wallets</th><th scope="col">Held now</th><th scope="col">Topped up</th><th scope="col">Spent</th><th scope="col">Credits and corrections</th></tr></thead>
        <tbody>{view.totals.map(t => <tr key={t.currency + t.simulated}><td>{t.simulated ? `${t.currency} · simulated` : t.currency}</td><td>{t.accounts}</td><td>{walletMoney(t.currency, t.balanceMinor)}</td><td>{walletMoney(t.currency, t.toppedUpMinor)}</td><td>{walletMoney(t.currency, t.spentMinor)}</td><td>{walletMoney(t.currency, t.otherMinor)}</td></tr>)}</tbody>
      </table></div>}
    </section>

    {view.review.length > 0 && <section className="ap-section"><h2>Top-ups to check</h2>
      <ul className="ap-list">{view.review.map(r => <li key={r.id}><strong>{r.account.displayName}</strong> · {walletMoney(r.currency, r.amountMinor)} · {r.status === "needs_review" ? "needs staff" : "waiting for payment"}{r.wooOrderId ? ` · WooCommerce order ${r.wooOrderId}` : r.medusaOrder ? ` · Medusa order ${r.medusaOrder}` : ""}{r.note ? <small> {r.note}</small> : null}
        <small> Account id {r.account.id}</small></li>)}</ul>
    </section>}

    {admin && <section className="ap-section"><h2>Correct a balance</h2>
      <p className="ct-muted">For example, credit a top-up paid after it was replaced. Use a minus sign to remove money. You confirm it’s you first; it is recorded under your name and shown to the member.</p>
      <div className="ap-grid">
        <label className="ct-field">Account id<input value={adjust.accountId} onChange={e => setAdjust({ ...adjust, accountId: e.target.value })} /></label>
        <label className="ct-field">Amount ({view.settings.currency})<input inputMode="decimal" value={adjust.amount} onChange={e => setAdjust({ ...adjust, amount: e.target.value })} placeholder="20 or -5.50" /></label>
        <label className="ct-field">Reason the member will see<input value={adjust.reason} onChange={e => setAdjust({ ...adjust, reason: e.target.value })} /></label>
      </div>
      <button type="button" className="ct-button" disabled={busy} onClick={() => void run("/api/admin/wallet/adjustments", "POST", adjust, "Balance corrected.").then(ok => { if (ok) setAdjust({ accountId: "", amount: "", reason: "" }); })}>Correct balance</button>
    </section>}

    {admin && <section className="ap-section"><h2>Settings</h2>
      {toggle("enabled", "Wallet on")}
      {toggle("payPlans", "Members can pay for plans from the wallet")}
      {toggle("payPromotions", "Members can pay for promotions from the wallet")}
      {toggle("giveUpToDelete", "Members can give up their wallet money to delete their account (ask a lawyer first)")}
      <div className="ap-grid">
        {field("currency", "Currency")}
        {field("minimum", "Smallest top-up")}
        {field("maximum", "Largest top-up")}
        {field("balance", "Most a wallet can hold")}
        {field("presets", "Quick amounts", "Up to six, separated by commas.")}
      </div>
      {view.updated && <p className="ct-muted">Last changed {new Date(view.updated.at).toLocaleString("en-GB")}.</p>}
      <button type="button" className="ct-button" disabled={busy} onClick={save}>Save wallet settings</button>
    </section>}

    <section className="ap-section"><h2>Latest entries</h2>
      {view.recent.length === 0 ? <p className="ct-muted">Nothing yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">When</th><th scope="col">Member</th><th scope="col">What</th><th scope="col">Amount</th></tr></thead>
        <tbody>{view.recent.map(e => <tr key={e.id}><td>{new Date(e.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td>{e.account.displayName}</td><td>{e.label}{e.note ? <small> {e.note}</small> : null}{e.simulated ? <small> simulated</small> : null}</td><td>{walletMoney(e.currency, e.amountMinor)}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
