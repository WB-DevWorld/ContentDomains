"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { intelDate, intelMoney, intelStatus, type IntelPlan } from "./Intelligence";
import { AdminIntelligenceReports } from "./AdminIntelligenceReports";
import "./intelligence.css";

// Admin › Data & Intelligence (M-135): prices and wording of the Data & Intelligence plans,
// the seller block on their invoices, who holds a plan, every invoice, and the business
// pilot offer. Saving asks for a recent password and is audited.
type Prices = { monthly: number; quarterly: number; annual: number };
type Entry = { name: string; prices: Prices; fromPrice: boolean; summary: string; audience: string; features: string[]; seats: number };
type Settings = { currency: "GHS"; checkoutEnabled: boolean; testPrices: boolean; plans: Record<IntelPlan, Entry>; issuer: { name: string; address: string; email: string; taxId: string; footer: string } };
type View = {
  settings: Settings; updated: { by: string | null; at: string } | null;
  server: { mode: string; paystackReady: boolean; checkoutOpen: boolean; reason: string | null; callbackPath: string };
  totals: { paid: number; simulated: number; currency: string };
  subscriptions: { accountId: string; displayName: string; handle: string | null; plan: IntelPlan; name: string; status: string; paidThrough: string }[];
  invoices: { id: string; number: string; name: string; months: number; amount: number; currency: string; status: string; simulated: boolean; createdAt: string; displayName: string; note: string | null; reference: string | null; billTo: { name: string; organisation: string; email: string } }[];
};
type PilotSettings = { enabled: boolean; plan: string; months: number; cap: number; endsOn: string | null; who: "organisations" | "organisations_and_sellers" };
type PilotView = { settings: PilotSettings; plans: string[]; taken: number; claims: { place: number; accountId: string; displayName: string; handle: string | null; plan: string; grantedThrough: string; claimedAt: string; planNow: string }[] };
const PLANS: IntelPlan[] = ["reports", "pro", "enterprise"];
const PRICE_LABEL: Record<keyof Prices, string> = { monthly: "1 month", quarterly: "3 months", annual: "12 months" };

export default function AdminIntelligence() {
  return <AccountRequired><Content /></AccountRequired>;
}

function Content() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const view = useResource<View>(allowed ? "/api/admin/intelligence" : null, viewerScope(session));
  const pilot = useResource<PilotView>(allowed ? "/api/admin/pilot" : null, viewerScope(session));
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (view.error) return <div className="ct-page"><Problem message={view.error} retry={view.reload} /></div>;
  if (!view.data) return <div className="ct-page"><Loading text="Opening Data & Intelligence…" /></div>;
  const data = view.data;
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Data & Intelligence</h1>
      <p>The separate range of insight plans for marketers, researchers, sales teams and investors, and the business pilot offer. Buyers see the <Link className="ct-text-link" href="/intelligence/">plans page</Link>.</p></div></header>
    <section className="ap-section" aria-labelledby="ai-status"><h2 id="ai-status">Checkout</h2>
      <p>{data.server.checkoutOpen ? "Buyers can pay now." : `Checkout is closed: ${data.server.reason}`} Payments: <strong>{data.server.mode}</strong>{data.server.mode !== "simulate" ? `, Paystack ${data.server.paystackReady ? "connected" : "not connected"}` : ""}.</p>
      <p>Paid so far: <strong>{intelMoney(data.totals.currency, data.totals.paid)}</strong>{data.totals.simulated > 0 ? ` (plus ${intelMoney(data.totals.currency, data.totals.simulated)} simulated on staging)` : ""}.</p>
      <small className="ap-hint">Paystack sends buyers back to {data.server.callbackPath}; its webhook is the same one plans use. On the live server, checkout stays closed while “Test prices” is ticked, so nothing is charged before the prices are confirmed.</small>
    </section>
    <AdminIntelligenceReports />
    <SettingsForm data={data} reload={view.reload} />
    {pilot.data ? <PilotForm data={pilot.data} reload={pilot.reload} /> : pilot.error ? <Problem message={pilot.error} retry={pilot.reload} /> : null}
    <section className="ap-section" aria-labelledby="ai-subs"><h2 id="ai-subs">Plan holders</h2>
      {data.subscriptions.length === 0 ? <p className="ct-muted">Nobody has bought a plan yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Account</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Paid through</th></tr></thead>
        <tbody>{data.subscriptions.map(row => <tr key={row.accountId}><th scope="row">{row.displayName}{row.handle ? <small className="ct-muted"> @{row.handle}</small> : null}</th><td>{row.name}</td><td>{row.status === "active" ? "Active" : "Ended"}</td><td>{intelDate(row.paidThrough)}</td></tr>)}</tbody>
      </table></div>}
    </section>
    <InvoiceTable data={data} reload={view.reload} />
  </div>;
}

function SettingsForm({ data, reload }: { data: View; reload: () => void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<Settings>(data.settings);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  useEffect(() => { setDraft(data.settings); }, [data.settings]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const setPlan = (plan: IntelPlan, change: Partial<Entry>) => setDraft({ ...draft, plans: { ...draft.plans, [plan]: { ...draft.plans[plan], ...change } } });
  const setIssuer = (key: keyof Settings["issuer"], value: string) => setDraft({ ...draft, issuer: { ...draft.issuer, [key]: value } });
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/intelligence/settings", { method: "PUT", csrfToken: session.csrfToken, body: draft }); setDone("Saved. New checkouts use these prices; invoices already issued keep theirs."); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <section className="ap-section" aria-labelledby="ai-switches"><h2 id="ai-switches">Switches</h2>
      <label className="ap-switch"><input type="checkbox" checked={draft.checkoutEnabled} onChange={event => setDraft({ ...draft, checkoutEnabled: event.target.checked })} /> Let buyers pay for plans</label>
      <label className="ap-switch"><input type="checkbox" checked={draft.testPrices} onChange={event => setDraft({ ...draft, testPrices: event.target.checked })} /> Test prices (shows an introductory-price note; the live server refuses payment while ticked)</label>
    </section>
    {PLANS.map(plan => { const entry = draft.plans[plan]; return <section key={plan} className="ap-section" aria-labelledby={`ai-${plan}`}>
      <h2 id={`ai-${plan}`}>{entry.name}</h2>
      <div className="ap-rules">
        <label className="ct-field">Name<input value={entry.name} maxLength={40} onChange={event => setPlan(plan, { name: event.target.value })} /></label>
        {(Object.keys(PRICE_LABEL) as (keyof Prices)[]).map(key => <label key={key} className="ct-field">{draft.currency} for {PRICE_LABEL[key]}<input type="number" min={1} step="0.01" inputMode="decimal" value={entry.prices[key]} onChange={event => setPlan(plan, { prices: { ...entry.prices, [key]: Number(event.target.value) } })} /></label>)}
        <label className="ct-field">Users included<input type="number" min={1} max={1000} step={1} value={entry.seats} onChange={event => setPlan(plan, { seats: Number(event.target.value) })} /></label>
      </div>
      <label className="ap-switch"><input type="checkbox" checked={entry.fromPrice} onChange={event => setPlan(plan, { fromPrice: event.target.checked })} /> Show the price as “from”</label>
      <label className="ct-field">Summary<textarea rows={2} maxLength={300} value={entry.summary} onChange={event => setPlan(plan, { summary: event.target.value })} /></label>
      <label className="ct-field">Who it suits<input value={entry.audience} maxLength={200} onChange={event => setPlan(plan, { audience: event.target.value })} /></label>
      <label className="ct-field">What it includes, one per line<textarea rows={5} value={entry.features.join("\n")} onChange={event => setPlan(plan, { features: event.target.value.split("\n").map(line => line.trim()).filter(Boolean).slice(0, 12) })} /></label>
    </section>; })}
    <section className="ap-section" aria-labelledby="ai-issuer"><h2 id="ai-issuer">On every invoice</h2>
      <div className="ap-rules">
        <label className="ct-field">Seller name<input value={draft.issuer.name} maxLength={120} onChange={event => setIssuer("name", event.target.value)} /></label>
        <label className="ct-field">Seller address<input value={draft.issuer.address} maxLength={300} onChange={event => setIssuer("address", event.target.value)} /></label>
        <label className="ct-field">Seller email<input type="email" value={draft.issuer.email} maxLength={200} onChange={event => setIssuer("email", event.target.value)} /></label>
        <label className="ct-field">Seller tax number (TIN)<input value={draft.issuer.taxId} maxLength={60} onChange={event => setIssuer("taxId", event.target.value)} /></label>
      </div>
      <label className="ct-field">Footer<textarea rows={2} maxLength={600} value={draft.issuer.footer} onChange={event => setIssuer("footer", event.target.value)} /></label>
      <small className="ap-hint">No VAT or levies are added until the tax review decides how they apply. Each invoice keeps the seller block it was issued with.</small>
    </section>
    <div className="ap-save"><button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save plans and invoice details"}</button></div>
    <p className="ct-admin-meta">Saving asks for your password again if you haven’t entered it recently, and is recorded under your name.{data.updated ? ` Last changed ${new Date(data.updated.at).toLocaleString()}.` : " Until you save here, the defaults from the monetisation strategy apply."}</p>
    {issue && <Problem message={issue} />}
    {done && <p className="ct-success-text" role="status">{done}</p>}
  </form>;
}

function PilotForm({ data, reload }: { data: PilotView; reload: () => void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<PilotSettings>(data.settings);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  useEffect(() => { setDraft(data.settings); }, [data.settings]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/pilot", { method: "PUT", csrfToken: session.csrfToken, body: { ...draft, endsOn: draft.endsOn || null } }); setDone("Saved."); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <section className="ap-section" aria-labelledby="ai-pilot"><h2 id="ai-pilot">Business pilot offer</h2>
      <p>{data.taken.toLocaleString()} of {data.settings.cap.toLocaleString()} places taken. Businesses claim it on their Membership page. Nothing is charged; after the free months the usual renewal reminders, grace period and move to Free apply.</p>
      <label className="ap-switch"><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /> Offer is open</label>
      <div className="ap-rules">
        <label className="ct-field">Plan<select value={draft.plan} onChange={event => setDraft({ ...draft, plan: event.target.value })}>{data.plans.map(plan => <option key={plan} value={plan}>{plan}</option>)}</select></label>
        <label className="ct-field">Free months<input type="number" min={1} max={12} step={1} value={draft.months} onChange={event => setDraft({ ...draft, months: Number(event.target.value) })} /></label>
        <label className="ct-field">Number of businesses<input type="number" min={0} step={1} value={draft.cap} onChange={event => setDraft({ ...draft, cap: Number(event.target.value) })} /></label>
        <label className="ct-field">Last day to claim<input type="date" value={draft.endsOn ?? ""} onChange={event => setDraft({ ...draft, endsOn: event.target.value || null })} /></label>
        <label className="ct-field">Who counts as a business<select value={draft.who} onChange={event => setDraft({ ...draft, who: event.target.value as PilotSettings["who"] })}>
          <option value="organisations_and_sellers">Business accounts, and anyone who has listed a service</option>
          <option value="organisations">Business accounts only</option>
        </select></label>
      </div>
      <div className="ap-save"><button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save pilot offer"}</button></div>
      {issue && <Problem message={issue} />}
      {done && <p className="ct-success-text" role="status">{done}</p>}
      {data.claims.length > 0 && <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">#</th><th scope="col">Business</th><th scope="col">Claimed</th><th scope="col">Free through</th><th scope="col">Plan now</th></tr></thead>
        <tbody>{data.claims.map(row => <tr key={row.accountId}><td>{row.place}</td><th scope="row">{row.displayName}{row.handle ? <small className="ct-muted"> @{row.handle}</small> : null}</th><td>{intelDate(row.claimedAt)}</td><td>{intelDate(row.grantedThrough)}</td><td>{row.planNow}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </form>;
}

function InvoiceTable({ data, reload }: { data: View; reload: () => void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  async function check(id: string) {
    if (!session) return;
    setBusy(id); setIssue("");
    try { const result = await api<{ outcome: string }>(`/api/admin/intelligence/invoices/${encodeURIComponent(id)}/check`, { method: "POST", csrfToken: session.csrfToken }); setIssue(`Paystack check: ${result.outcome}.`); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function resolve(id: string) {
    if (!session) return;
    const note = notes[id]?.trim();
    if (!note) return;
    setBusy(id); setIssue("");
    try { await api(`/api/admin/intelligence/invoices/${encodeURIComponent(id)}/resolve`, { method: "POST", csrfToken: session.csrfToken, body: { note } }); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  return <section className="ap-section" aria-labelledby="ai-invoices"><h2 id="ai-invoices">Invoices</h2>
    {issue && <p className="ct-muted" role="status">{issue}</p>}
    {data.invoices.length === 0 ? <p className="ct-muted">No invoices yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
      <thead><tr><th scope="col">Number</th><th scope="col">Buyer</th><th scope="col">Plan</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col"><span className="ct-invite-sr">Actions</span></th></tr></thead>
      <tbody>{data.invoices.map(row => <tr key={row.id}>
        <th scope="row"><Link className="ct-text-link" href={`/intelligence/invoice/?id=${encodeURIComponent(row.id)}`}>{row.number}</Link><br /><small className="ct-muted">{intelDate(row.createdAt)}</small></th>
        <td>{row.billTo.organisation || row.billTo.name}<br /><small className="ct-muted">{row.displayName} · {row.billTo.email}</small></td>
        <td>{row.name}, {row.months} mo</td>
        <td>{intelMoney(row.currency, row.amount)}</td>
        <td>{intelStatus(row.status)}{row.simulated ? " (simulated)" : ""}{row.note ? <><br /><small className="ct-muted">{row.note}</small></> : null}</td>
        <td>{row.status === "awaiting_payment" && row.reference && <button type="button" className="ct-text-button" disabled={busy === row.id} onClick={() => void check(row.id)}>Check with Paystack</button>}
          {row.status === "needs_review" && <>
            <label className="ct-field">What was done<input value={notes[row.id] ?? ""} maxLength={500} placeholder="Refunded in Paystack" onChange={event => setNotes({ ...notes, [row.id]: event.target.value })} /></label>
            <button type="button" className="ct-button" disabled={busy === row.id || !notes[row.id]?.trim()} onClick={() => void resolve(row.id)}>Mark handled</button>
          </>}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
