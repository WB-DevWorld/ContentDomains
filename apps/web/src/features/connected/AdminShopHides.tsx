"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import type { Session } from "./contracts";
import type { Product } from "./shop-catalog";
import { viewerScope } from "./social-scope";

// M-130: hide a product, or every product of one owner in one store, from Matlao only. What
// may be sold is decided upstream (PIM, Commerce Bridge, Medusa's Matlao channel); Matlao can
// only say no. Each hide keeps its reason, and upstream teams read the active list, so a hide
// that stays should be moved upstream.
type Hide = { id: string; kind: "product" | "owner"; store: string; target: string; label: string; reason: string; createdAt: string; liftedAt: string | null; liftReason: string | null };
type Listed = Product & { hidden?: boolean; owner?: { code: string; name: string } };

const storeOf = (p: Listed) => p.store?.key ?? "woo";
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function AdminShopHides({ session, products, onChanged }: { session: Session; products: Listed[]; onChanged: () => void }) {
  const [history, setHistory] = useState(false);
  const result = useResource<{ hides: Hide[] }>(`/api/admin/shop/hides${history ? "?all=1" : ""}`, viewerScope(session));
  const [kind, setKind] = useState<"product" | "owner">("product");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [lifting, setLifting] = useState<string | null>(null);
  const [liftReason, setLiftReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");

  const visible = products.filter(p => !p.hidden);
  const owners = Array.from(new Map(products.filter(p => p.owner).map(p => [`${storeOf(p)}|${p.owner!.code}`, `${p.owner!.name} · ${p.store?.label ?? "Matlao"}`])).entries());

  async function run(path: string, body: unknown, done: string) {
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method: "POST", csrfToken: session.csrfToken, body }); setReceipt(done); setTarget(""); setReason(""); setLifting(null); setLiftReason(""); result.reload(); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function hide() {
    if (kind === "product") void run("/api/admin/shop/hides", { kind, target, reason }, "Hidden on Matlao. Members no longer see it, and it can't be bought here.");
    else { const [store, code] = target.split("|"); void run("/api/admin/shop/hides", { kind, store, target: code, reason }, "That owner's products are hidden on Matlao."); }
  }

  const hides = result.data?.hides ?? [];
  return <div className="ap-hides">
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}
    <form className="ap-rules" onSubmit={event => { event.preventDefault(); hide(); }}>
      <label className="ct-field">Hide
        <select value={kind} onChange={event => { setKind(event.target.value as typeof kind); setTarget(""); }}>
          <option value="product">One product</option>
          <option value="owner">Every product of one owner</option>
        </select></label>
      <label className="ct-field">{kind === "product" ? "Product" : "Owner"}
        <select value={target} onChange={event => setTarget(event.target.value)} required>
          <option value="">Choose…</option>
          {kind === "product"
            ? visible.map(p => <option key={p.id} value={p.id}>{p.title}{p.owner ? ` · ${p.owner.name}` : ""}{p.store ? ` · ${p.store.label}` : ""}</option>)
            : owners.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      <label className="ct-field">Reason<input value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={500} required placeholder="For example: complaint about the listing" /><small className="ap-hint">Kept with the hide and shared with the teams upstream.</small></label>
      <div className="ap-save"><button className="ct-button" type="submit" disabled={busy || !target || reason.trim().length < 3}>{busy ? "Hiding…" : "Hide on Matlao"}</button></div>
    </form>

    <div className="ap-save"><label className="ap-switch"><input type="checkbox" checked={history} onChange={event => setHistory(event.target.checked)} /> Show lifted hides too</label></div>
    {result.error ? <p className="ct-error-text" role="alert">{result.error} <button className="ct-button ct-button-soft" type="button" onClick={result.reload}>Try again</button></p>
      : !result.data ? <p className="ct-muted">Opening hides…</p>
      : hides.length === 0 ? <p className="ct-muted">Nothing is hidden. Everything the stores offer on Matlao is listed.</p>
      : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Hidden</th><th scope="col">Reason</th><th scope="col">Since</th><th scope="col">Step</th></tr></thead>
        <tbody>{hides.map(h => <tr key={h.id}>
          <td><strong>{h.label || h.target}</strong><small>{h.kind === "owner" ? "Every product of this owner" : "One product"} · {h.store}</small></td>
          <td>{h.reason}{h.liftedAt && <small>Lifted {day(h.liftedAt)}{h.liftReason ? `: ${h.liftReason}` : ""}</small>}</td>
          <td>{day(h.createdAt)}</td>
          <td>{h.liftedAt ? <span className="ct-admin-badge">Lifted</span> : lifting === h.id
            ? <div className="ct-admin-plan-form"><input aria-label="Why it is shown again (optional)" value={liftReason} onChange={event => setLiftReason(event.target.value)} placeholder="Why (optional)" maxLength={500} />
                <button className="ct-button" type="button" disabled={busy} onClick={() => void run(`/api/admin/shop/hides/${encodeURIComponent(h.id)}/lift`, { reason: liftReason }, "Shown on Matlao again.")}>Show again</button>
                <button className="ct-button ct-button-soft" type="button" onClick={() => setLifting(null)}>Cancel</button></div>
            : <button className="ct-button ct-button-soft" type="button" onClick={() => { setLifting(h.id); setLiftReason(""); }}>Show again…</button>}</td>
        </tr>)}</tbody>
      </table></div>}
  </div>;
}
