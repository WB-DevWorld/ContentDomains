"use client";
import { useState } from "react";
import { NumberBox, numbersReady } from "./number-box";
import { readNumber } from "./number-box-rules";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import type { Session } from "./contracts";
import { viewerScope } from "./social-scope";

// M-117 addendum: what each connected store pays Matlao. A monthly connection fee, a commission
// on sales made here, and for stores that send buyers out: a prepaid fee per click, a commission
// on sales the store reports (tracked), or both. Everything is prepaid from the owner's wallet;
// a store that owes is not listed until it is settled.
type Rate = { kind: "percent" | "fixed"; value: number };
type Terms = { ownerAccountId: string | null; ownerName: string | null; currency: string; monthlyFeeMinor: number; paidUntil: string | null; saleRate: Rate; outModel: "none" | "click" | "tracked" | "both"; clickRate: Rate; trackedRate: Rate; hasTrackingToken: boolean };
type Charge = { id: string; kind: string; reference: string; amountMinor: number; currency: string; status: string; simulated: boolean; createdAt: string };
type Store = { key: string; kind: string; mode: string; label: string; terms: Terms | null; standing: { listed: boolean; reason: string | null; owedMinor: number; balanceMinor: number }; last30Days: { clicks: number; trackedSales: number }; collectedMinor: number; owedMinor: number; charges: Charge[] };
type Draft = { owner: string; fee: string; saleKind: Rate["kind"]; sale: string; outModel: Terms["outModel"]; clickKind: Rate["kind"]; click: string; trackedKind: Rate["kind"]; tracked: string };

const ghs = (minor: number) => `GHS ${(minor / 100).toFixed(2)}`;
const KIND: Record<string, string> = { monthly: "Monthly fee", click: "Click", tracked_sale: "Tracked sale", tracked_refund: "Tracked refund", sale_commission: "Sale commission", sale_refund: "Commission returned" };
const OUT: Record<Terms["outModel"], string> = { none: "No send-out charge", click: "Prepaid fee per click", tracked: "Commission on tracked sales", both: "Both" };
// Percent rates travel as basis points (100 = 1%); fixed ones in pesewas.
const shown = (rate: Rate) => String(rate.value / 100);
/** A price box that goes away takes its unreadable text with it, so nothing unseen stops the save. */
function withModel(draft: Draft, outModel: Terms["outModel"], terms: Terms | null): Draft {
  const readable = (text: string) => !readNumber(text, { min: 0, decimals: 2 }).issue;
  const uses = (model: Terms["outModel"]) => outModel === model || outModel === "both";
  return { ...draft, outModel,
    click: uses("click") || readable(draft.click) ? draft.click : terms ? shown(terms.clickRate) : "0",
    tracked: uses("tracked") || readable(draft.tracked) ? draft.tracked : terms ? shown(terms.trackedRate) : "0" };
}
const stored = (kind: Rate["kind"], text: string) => ({ kind, value: Math.round(Number(text || 0) * 100) });
const rateText = (rate: Rate) => rate.kind === "percent" ? `${rate.value / 100}%` : ghs(rate.value);
const draftOf = (t: Terms | null): Draft => ({
  owner: t?.ownerAccountId ?? "", fee: t ? String(t.monthlyFeeMinor / 100) : "0",
  saleKind: t?.saleRate.kind ?? "percent", sale: t ? shown(t.saleRate) : "0", outModel: t?.outModel ?? "none",
  clickKind: t?.clickRate.kind ?? "fixed", click: t ? shown(t.clickRate) : "0", trackedKind: t?.trackedRate.kind ?? "percent", tracked: t ? shown(t.trackedRate) : "0",
});

export function AdminStoreFees({ session }: { session: Session }) {
  const result = useResource<{ stores: Store[] }>("/api/admin/shop/stores", viewerScope(session));
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const [token, setToken] = useState<{ store: string; value: string } | null>(null);

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    setBusy(true); setIssue(""); setReceipt("");
    try { const answer = await api<{ token?: string }>(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); return answer; }
    catch (error) { setIssue(errorText(error)); return null; }
    finally { setBusy(false); }
  }
  const path = (key: string) => `/api/admin/shop/stores/${encodeURIComponent(key)}`;
  async function save(store: Store) {
    if (!numbersReady()) return;
    const d = draft!;
    const ok = await run(path(store.key), "PUT", {
      ownerAccountId: d.owner.trim() || null, monthlyFeeMinor: Math.round(Number(d.fee || 0) * 100),
      saleRate: stored(d.saleKind, d.sale), outModel: d.outModel, clickRate: stored(d.clickKind, d.click), trackedRate: stored(d.trackedKind, d.tracked),
    }, `Terms for ${store.label} saved.`);
    if (ok) setOpen(null);
  }
  async function newToken(store: Store) {
    const answer = await run(`${path(store.key)}/steps`, "POST", { action: "token" }, "New tracking token made. The old one no longer works.");
    if (answer?.token) setToken({ store: store.key, value: answer.token });
  }

  if (result.error) return <p className="ct-error-text" role="alert">{result.error}</p>;
  const stores = result.data?.stores;
  if (!stores) return <p className="ct-muted">Loading connected stores…</p>;
  if (stores.length === 0) return <p className="ct-muted">No stores are connected. Stores are added on the server (MATLAO_SHOP_STORES).</p>;

  const rate = (label: string, kindKey: "saleKind" | "clickKind" | "trackedKind", valueKey: "sale" | "click" | "tracked") => <label className="ct-field">{label}
    <span className="ct-admin-plan-form">
      <select aria-label={`${label}: kind`} value={draft![kindKey]} onChange={e => setDraft({ ...draft!, [kindKey]: e.target.value as Rate["kind"] })}><option value="percent">Percent of the price</option><option value="fixed">Fixed amount (GHS)</option></select>
      <NumberBox aria-label={`${label}: amount`} min={0} decimals={2} value={draft![valueKey]} onText={value => setDraft({ ...draft!, [valueKey]: value })} />
    </span></label>;

  return <>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}
    {token && <div className="mb-notice" role="status"><strong>Tracking token for {token.store}, shown once:</strong> <code>{token.value}</code>
      <small className="ap-hint">Put it in the store’s Matlao tracking plugin. Matlao keeps only a fingerprint of it.</small>
      <button className="ct-button ct-button-soft" type="button" onClick={() => setToken(null)}>Hide</button></div>}
    <div className="ct-admin-table-wrap"><table className="ct-admin-table">
      <thead><tr><th scope="col">Store</th><th scope="col">Terms</th><th scope="col">Standing</th><th scope="col">Last 30 days</th><th scope="col">Steps</th></tr></thead>
      <tbody>{stores.map(store => <tr key={store.key}>
        <td><strong>{store.label}</strong><small>{store.key} · {store.kind === "medusa" ? "Medusa" : "WooCommerce"} · {store.mode === "sell" ? "Sells here" : "Sends buyers out"}</small></td>
        <td>{store.terms ? <>
          <span>{store.terms.ownerName ?? "No owner"}</span>
          <small>Monthly {ghs(store.terms.monthlyFeeMinor)}{store.terms.paidUntil ? `, paid until ${new Date(store.terms.paidUntil).toLocaleDateString()}` : ""}</small>
          {store.mode === "sell" ? <small>Sale commission {rateText(store.terms.saleRate)}</small> : <small>{OUT[store.terms.outModel]}{store.terms.outModel === "click" || store.terms.outModel === "both" ? ` · click ${rateText(store.terms.clickRate)}` : ""}{store.terms.outModel === "tracked" || store.terms.outModel === "both" ? ` · tracked ${rateText(store.terms.trackedRate)}` : ""}</small>}
        </> : <small>Free: no terms set</small>}</td>
        <td><span className="ct-admin-badge">{store.standing.listed ? "Listed" : "Hidden"}</span>{store.standing.reason && <small>{store.standing.reason}</small>}
          <small>Wallet {ghs(store.standing.balanceMinor)} · owes {ghs(store.owedMinor)} · paid {ghs(store.collectedMinor)}</small></td>
        <td>{store.last30Days.clicks} clicks<small>{store.last30Days.trackedSales} tracked sales</small>
          {store.charges.slice(0, 3).map(c => <small key={c.id}>{KIND[c.kind] ?? c.kind} {ghs(c.amountMinor)} · {c.status}{c.simulated ? " · simulated" : ""}</small>)}</td>
        <td><div className="ct-admin-plan-form">
          <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setOpen(store.key); setDraft(draftOf(store.terms)); }}>Edit terms</button>
          {store.terms && store.terms.monthlyFeeMinor > 0 && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void run(`${path(store.key)}/steps`, "POST", { action: "renew" }, "Renewal tried from the owner’s wallet.")}>Renew now</button>}
          {store.owedMinor > 0 && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void run(`${path(store.key)}/steps`, "POST", { action: "settle" }, "Settling tried from the owner’s wallet.")}>Settle</button>}
          {store.terms && store.mode === "redirect" && (store.terms.outModel === "tracked" || store.terms.outModel === "both") && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void newToken(store)}>{store.terms.hasTrackingToken ? "Replace tracking token" : "Make tracking token"}</button>}
        </div></td>
      </tr>)}</tbody>
    </table></div>
    {open && draft && (() => { const store = stores.find(s => s.key === open)!; return <div className="ap-section" aria-label={`Terms for ${store.label}`}>
      <h3>Terms for {store.label}</h3>
      <div className="ap-rules">
        <label className="ct-field">Owner account id<input value={draft.owner} onChange={e => setDraft({ ...draft, owner: e.target.value })} placeholder="Account id from Admin › Users" /><small className="ap-hint">Fees are taken from this account’s Matlao wallet, in advance.</small></label>
        <label className="ct-field">Monthly connection fee (GHS)<NumberBox min={0} decimals={2} value={draft.fee} onText={value => setDraft({ ...draft, fee: value })} /></label>
        {store.mode === "sell" ? rate("Commission on each sale here", "saleKind", "sale") : <>
          <label className="ct-field">How the store pays for buyers sent to it<select value={draft.outModel} onChange={e => setDraft(withModel(draft, e.target.value as Terms["outModel"], store.terms))}>{Object.entries(OUT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {(draft.outModel === "click" || draft.outModel === "both") && rate("Fee per click (percent is of the listed price)", "clickKind", "click")}
          {(draft.outModel === "tracked" || draft.outModel === "both") && rate("Commission on each tracked sale", "trackedKind", "tracked")}
        </>}
      </div>
      <div className="ap-save"><button className="ct-button" type="button" disabled={busy} onClick={() => void save(store)}>{busy ? "Saving…" : "Save terms"}</button>
        <button className="ct-button ct-button-soft" type="button" onClick={() => setOpen(null)}>Cancel</button>
        <small>Saving needs you to confirm it’s you and is recorded under your name.</small></div>
    </div>; })()}
  </>;
}
