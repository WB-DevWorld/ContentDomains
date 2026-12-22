"use client";
import Link from "next/link";
import { useState } from "react";
import { useResource } from "./resource";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { revenueCsv, revenueCsvName } from "./revenue-csv";

// Admin > Revenue (M-074): only money Matlao has verified, per currency and never added
// across currencies; simulated and staff rows apart; FLAIROC as clicks, not sales; no costs.
type Totals = { currency: string; plans: number; goods: number; delivery: number; refunds: number; net: number };
type DayRow = { day: string; currency: string; plans: number; goods: number; delivery: number; refunds: number };
type Aside = { stream: string; currency: string; amount: number; count: number };
type Report = {
  range: { from: string; to: string; timezone: string };
  payments: { mode: string; note: string | null };
  revenue: Totals[]; byDay: DayRow[]; simulated: Aside[]; excluded: Aside[]; held: { currency: string; amount: number; count: number }[];
  flairoc: { note: string; source: { source: "manual" | "feed"; feed: { url: string; lastGoodAt: string | null; lastError: string | null; count: number } | null }; clicks: number; byProduct: { product: string; title: string; total: number; surfaces: Record<string, number> }[]; bySurface: Record<string, number> };
  funnel: { productImpressions: number; productViews: number; bagAdds: number; checkoutStarts: number; paidOrders: number; simulatedPaidOrders: number };
  campaigns: { note: string; rows?: { bucket: string; currency: string; campaigns: number; paid: number; refunded: number; refundDue: number; net: number }[];
    byDay?: { day: string; currency: string; campaignsPaid: number; refundsMade: number; paid: number; refunded: number; net: number }[] }; costs: string; notes: string[];
};
const STREAM: Record<string, string> = { plans: "Plans", goods: "Shop goods", delivery: "Delivery", refunds: "Refunds" };
const SURFACES = ["shop", "feed", "explore", "post"];
const amount = (currency: string, value: number) => `${currency} ${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Saves the report the page shows as a CSV file for accounting (M-079); nothing is fetched again. */
function downloadCsv(report: Report) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + revenueCsv(report)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = revenueCsvName(report);
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const isoDay = (offset: number) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);

export default function AdminRevenue() {
  return <AccountRequired><AdminRevenueContent /></AccountRequired>;
}

function AdminRevenueContent() {
  const { session } = useSession();
  const allowed = hasDuty(session, "revenue.view");
  const [from, setFrom] = useState(() => isoDay(29));
  const [to, setTo] = useState(() => isoDay(0));
  const [range, setRange] = useState({ from, to });
  const result = useResource<Report>(allowed ? `/api/admin/revenue?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : null, viewerScope(session));

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const view = result.data;

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Revenue</h1>
      <p>Only money Matlao has verified: plan invoices read back from WooCommerce as paid, and shop goods and delivery payments recorded on orders, less shop refunds. Each currency is shown on its own. Days are UTC.</p></div>
      <div className="ap-save"><button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button>
        <button className="ct-button ct-button-soft" type="button" onClick={() => { if (view) downloadCsv(view); }} disabled={!view} aria-label="Download this report as CSV">Download CSV</button></div></header>

    <form className="ap-rules" onSubmit={event => { event.preventDefault(); setRange({ from, to }); }}>
      <label className="ct-field">From<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label className="ct-field">To<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
      <div className="ap-save"><button className="ct-button" type="submit">Show</button></div>
    </form>

    {result.error ? <Problem message={result.error} retry={result.reload} /> : !view ? <Loading text="Adding up verified payments…" /> : <>
      {view.payments.note && <p className="mb-notice" role="status">{view.payments.note}</p>}

      <section className="ap-section" aria-labelledby="rv-money"><h2 id="rv-money">Verified revenue · {view.range.from} to {view.range.to}</h2>
        {view.revenue.length === 0 ? <p className="ct-muted">No verified payments in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Currency</th><th scope="col">Plans</th><th scope="col">Shop goods</th><th scope="col">Delivery</th><th scope="col">Refunds</th><th scope="col">Net</th></tr></thead>
          <tbody>{view.revenue.map(t => <tr key={t.currency}><th scope="row">{t.currency}</th><td>{amount(t.currency, t.plans)}</td><td>{amount(t.currency, t.goods)}</td><td>{amount(t.currency, t.delivery)}</td><td>− {amount(t.currency, t.refunds)}</td><td><strong>{amount(t.currency, t.net)}</strong></td></tr>)}</tbody>
        </table></div>}
        <small className="ap-hint">{view.costs} No margins are shown.</small>
      </section>

      {view.byDay.length > 0 && <section className="ap-section" aria-labelledby="rv-days"><h2 id="rv-days">By day</h2>
        <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Day</th><th scope="col">Currency</th><th scope="col">Plans</th><th scope="col">Shop goods</th><th scope="col">Delivery</th><th scope="col">Refunds</th></tr></thead>
          <tbody>{view.byDay.map(d => <tr key={d.day + d.currency}><td>{d.day}</td><td>{d.currency}</td><td>{amount(d.currency, d.plans)}</td><td>{amount(d.currency, d.goods)}</td><td>{amount(d.currency, d.delivery)}</td><td>{amount(d.currency, d.refunds)}</td></tr>)}</tbody>
        </table></div>
      </section>}

      <section className="ap-section" aria-labelledby="rv-aside"><h2 id="rv-aside">Not counted as revenue</h2>
        <AsideTable title="Simulated (staging, no money moved)" rows={view.simulated} />
        <AsideTable title="Staff and curated accounts" rows={view.excluded} />
        <h3>Plan money held for a person</h3>
        {view.held.length === 0 ? <p className="ct-muted">None.</p> : <ul>{view.held.map(h => <li key={h.currency}>{amount(h.currency, h.amount)} · {h.count} invoice{h.count === 1 ? "" : "s"} (late, mismatched or refunded after the plan started; see Admin › Plans)</li>)}</ul>}
      </section>

      <section className="ap-section" aria-labelledby="rv-funnel"><h2 id="rv-funnel">Shop funnel</h2>
        <dl className="ap-facts">
          <div><dt>Product impressions</dt><dd>{view.funnel.productImpressions}</dd></div>
          <div><dt>Product views</dt><dd>{view.funnel.productViews}</dd></div>
          <div><dt>Bag adds</dt><dd>{view.funnel.bagAdds}</dd></div>
          <div><dt>Checkout starts</dt><dd>{view.funnel.checkoutStarts}</dd></div>
          <div><dt>Paid orders</dt><dd>{view.funnel.paidOrders}{view.funnel.simulatedPaidOrders > 0 ? ` (+${view.funnel.simulatedPaidOrders} simulated, not counted)` : ""}</dd></div>
        </dl>
        <small className="ap-hint">Counts, not people. The same visitor, step and product within 30 minutes counts once. Staff and curated accounts are left out.</small>
      </section>

      <section className="ap-section" aria-labelledby="rv-flairoc"><h2 id="rv-flairoc">FLAIROC outbound clicks</h2>
        <p><strong>{view.flairoc.note}</strong></p>
        <p className="ct-muted">Source: {view.flairoc.source.source === "feed" ? `feed (${view.flairoc.source.feed?.count ?? 0} products${view.flairoc.source.feed?.lastGoodAt ? `, last read ${new Date(view.flairoc.source.feed.lastGoodAt).toLocaleString()}` : ", not read yet: the Admin › Shop list stands in"}${view.flairoc.source.feed?.lastError ? `; last problem: ${view.flairoc.source.feed.lastError}` : ""})` : "the list in Admin › Shop"}.</p>
        {view.flairoc.byProduct.length === 0 ? <p className="ct-muted">No clicks in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Product</th>{SURFACES.map(s => <th scope="col" key={s}>{s}</th>)}<th scope="col">Clicks</th></tr></thead>
          <tbody>{view.flairoc.byProduct.map(p => <tr key={p.product}><td>{p.title}<small>{p.product}</small></td>{SURFACES.map(s => <td key={s}>{p.surfaces[s] ?? 0}</td>)}<td><strong>{p.total}</strong></td></tr>)}</tbody>
        </table></div>}
      </section>

      <section className="ap-section" aria-labelledby="rv-campaigns"><h2 id="rv-campaigns">Campaigns</h2>
        <p className="ct-muted">{view.campaigns.note}</p>
        {!view.campaigns.rows?.length ? <p className="ct-muted">No paid campaigns in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Kind</th><th scope="col">Campaigns</th><th scope="col">Paid</th><th scope="col">Refunded</th><th scope="col">Net</th><th scope="col">Refunds still owed</th></tr></thead>
          <tbody>{view.campaigns.rows.map(r => <tr key={r.bucket + r.currency}><td>{r.bucket === "counted" ? "Members" : r.bucket === "simulated" ? "Simulated (not money)" : "Staff and curated (not counted)"}</td><td>{r.campaigns}</td><td>{amount(r.currency, r.paid)}</td><td>{amount(r.currency, r.refunded)}</td><td><strong>{amount(r.currency, r.net)}</strong></td><td>{amount(r.currency, r.refundDue)}</td></tr>)}</tbody>
        </table></div>}
        {view.campaigns.byDay && view.campaigns.byDay.length > 0 && <><h3>Campaign money by day (members)</h3>
          <div className="ct-admin-table-wrap"><table className="ct-admin-table">
            <thead><tr><th scope="col">Day</th><th scope="col">Currency</th><th scope="col">Paid</th><th scope="col">Refunded</th><th scope="col">Net</th></tr></thead>
            <tbody>{view.campaigns.byDay.map(d => <tr key={d.day + d.currency}><td>{d.day}</td><td>{d.currency}</td><td>{amount(d.currency, d.paid)}{d.campaignsPaid ? <small> · {d.campaignsPaid}</small> : null}</td><td>{d.refunded ? "− " : ""}{amount(d.currency, d.refunded)}{d.refundsMade ? <small> · {d.refundsMade}</small> : null}</td><td><strong>{amount(d.currency, d.net)}</strong></td></tr>)}</tbody>
          </table></div>
          <small className="ap-hint">Budgets on the day they were paid, refunds on the day WooCommerce shows them refunded. Simulated, staff and curated campaigns are left out.</small></>}
      </section>

      <section className="ap-section"><h2>How this is counted</h2><ul>{view.notes.map(note => <li key={note}>{note}</li>)}</ul></section>
    </>}
  </div>;
}

function AsideTable({ title, rows }: { title: string; rows: Aside[] }) {
  return <><h3>{title}</h3>{rows.length === 0 ? <p className="ct-muted">None.</p> : <ul>{rows.map(r => <li key={r.stream + r.currency}>{STREAM[r.stream] ?? r.stream}: {amount(r.currency, r.amount)} · {r.count}</li>)}</ul>}</>;
}
