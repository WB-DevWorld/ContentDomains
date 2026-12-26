"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import type { Catalog, Product } from "./shop-catalog";
import { AdminStoreFees } from "./AdminStoreFees";
import { AdminShopHides } from "./AdminShopHides";
import { AdminShopRequests } from "./AdminShopRequests";
import { placeLine } from "./shop-delivery";

// Admin > Shop (M-057): where the official shop sells, delivery and pickup, FLAIROC
// links, and the orders that need a staff step (delivery quotes, dispatch, pickup).
// Products, prices and stock are managed in WooCommerce. Refunds are made there too.
// M-077: variable products are counted with how many variations can be bought; a variable
// product with no readable variations is not listed (see docs/BILLING-WOOCOMMERCE.md).
const variableCount = (products: Product[]) => {
  const variable = products.filter(p => p.variable);
  return variable.length ? ` (${variable.length} with options, ${variable.reduce((sum, p) => sum + (p.variations?.length ?? 0), 0)} variations)` : "";
};
type Settings = Catalog["settings"];
type Order = { id: string; accountId: string; displayName: string; stage: string; method: string; area: string; lines: { title: string; quantity: number }[]; goods: number; quote: number | null; simulated: boolean; wooOrderId: number | null; note: string | null; createdAt: string; backend?: string; orderNumber?: string | null; phone?: string | null; whatsapp?: string | null; address?: string | null; readyAt?: string | null; refunded?: number; checkingPayment?: boolean; paymentRefusal?: string | null; payment?: string | null; momoSubmittedAt?: string | null; deliveryOption?: { code: string; name: string } | null };
type View = { settings: Settings; updated: { by: string | null; at: string } | null; products: Product[]; source: string; reason: string | null; payments: { mode: string; simulated: boolean; woocommerce: string | null }; orders: Order[] };
const csv = (list: string[]) => list.join(", ");
const parse = (value: string) => value.split(/[\s,]+/).map(item => item.trim()).filter(Boolean);
const STAGE: Record<string, string> = { "awaiting-payment": "Waiting for payment", "awaiting-quote": "Needs a delivery quote", "quote-ready": "Quote sent", "delivery-due": "Delivery payment due", "quote-expired": "Quote expired", "ready-to-dispatch": "Paid · to dispatch", dispatched: "Dispatched", pickup: "Paid · to prepare for pickup", collected: "Collected", "refund-pending": "Refund in WooCommerce", refunded: "Refunded", cancelled: "Cancelled", "needs-review": "Needs a person" };

/** M-151: the member says they paid by MoMo; only Medusa has the proof, so staff check it there. */
const momoToCheck = (order: Order) => order.stage === "awaiting-payment" && Boolean(order.momoSubmittedAt);

export default function AdminShop() {
  return <AccountRequired><AdminShopContent /></AccountRequired>;
}

function AdminShopContent() {
  const { session } = useSession();
  const allowed = hasDuty(session, "shop.orders");
  const admin = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/shop" : null, viewerScope(session));
  const [draft, setDraft] = useState<Record<string, string | boolean> | null>(null);
  const [links, setLinks] = useState("");
  const [quotes, setQuotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const s = result.data?.settings;
    if (!s) return;
    setDraft({ officialEnabled: s.officialEnabled, officialCountries: csv(s.officialCountries), deliveryCountries: csv(s.deliveryCountries), pickupEnabled: s.pickupEnabled, pickupDesk: s.pickupDesk, externalEnabled: s.externalEnabled, externalCountries: csv(s.externalCountries), externalCategories: s.externalCategories.join(", "), domains: s.domains.join(", "), countries: Object.entries(s.countries).map(([code, name]) => `${code}=${name}`).join("\n"), quoteValidityHours: String(s.quoteValidityHours ?? 72), feedGroupEvery: String(s.feedGroupEvery ?? 12), deliveryAreas: (s.deliveryAreas ?? []).join("\n"), dollarsEnabled: s.dollarsEnabled === true });
    setLinks(s.externalProducts.map(p => `${p.category} | ${p.title} | ${p.url}`).join("\n"));
  }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  const view = result.data;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening the shop…" /></div>;

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function save() {
    const d = draft!;
    const countries = Object.fromEntries(String(d.countries).split("\n").map(line => line.split("=")).filter(parts => parts.length === 2).map(([code, name]) => [code.trim().toUpperCase(), name.trim()]));
    // M-073: a link keeps its id (and image, active flag) while its address stays the same,
    // so outbound clicks stay attached to the right product in Admin > Revenue.
    const previous = view!.settings.externalProducts;
    const used = new Set<string>();
    const externalProducts = links.split("\n").map(line => line.split("|").map(part => part.trim())).filter(parts => parts.length === 3).map(([category, title, url], index) => {
      const old = previous.find(p => p.url === url && !used.has(p.id));
      let id = old?.id ?? `link-${index + 1}`;
      for (let n = index + 1; used.has(id) || (!old && previous.some(p => p.id === id)); n++) id = `link-${n + 1}`;
      used.add(id);
      return { ...(old ?? {}), id, category, title, url };
    });
    void run("/api/admin/shop/settings", "PUT", {
      officialEnabled: d.officialEnabled, officialCountries: parse(String(d.officialCountries)).map(c => c.toUpperCase()), deliveryCountries: parse(String(d.deliveryCountries)).map(c => c.toUpperCase()),
      pickupEnabled: d.pickupEnabled, pickupDesk: d.pickupDesk, externalEnabled: d.externalEnabled, externalCountries: parse(String(d.externalCountries)).map(c => c.toUpperCase()),
      externalCategories: String(d.externalCategories).split(",").map(x => x.trim()).filter(Boolean), domains: String(d.domains).split(",").map(x => x.trim()).filter(Boolean), countries, externalProducts,
      quoteValidityHours: Number(d.quoteValidityHours), feedGroupEvery: Number(d.feedGroupEvery),
      dollarsEnabled: d.dollarsEnabled === true,
      deliveryAreas: String(d.deliveryAreas).split("\n").map(x => x.trim()).filter(Boolean),
    }, "Shop settings saved.");
  }
  const step = (order: Order, action: string, extra: Record<string, unknown> = {}) => run(`/api/admin/shop/orders/${encodeURIComponent(order.id)}/steps`, "POST", { action, ...extra }, "Order updated.");
  const field = (key: string, label: string, hint?: string) => <label className="ct-field">{label}<input value={String(draft[key])} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />{hint && <small className="ap-hint">{hint}</small>}</label>;
  const toggle = (key: string, label: string) => <label className="ap-switch"><input type="checkbox" checked={draft[key] === true} onChange={event => setDraft({ ...draft, [key]: event.target.checked })} /> {label}</label>;
  const open = view.orders.filter(o => ["needs-review", "awaiting-quote", "quote-expired", "ready-to-dispatch", "pickup", "refund-pending"].includes(o.stage) || momoToCheck(o) || Boolean(o.checkingPayment && o.paymentRefusal));

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin settings</span><h1>Shop</h1>
      <p>Orders that need a step and hidden products{admin ? ", where the official shop sells, delivery and pickup, and FLAIROC links" : ""}. Products, prices and stock are managed in WooCommerce. {admin ? "Settings changes need you to confirm it’s you. " : ""}What you do is recorded under your name.</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}

    <section className="ap-section"><h2>Catalogue</h2>
      <dl className="ap-facts">
        <div><dt>Products</dt><dd>{view.source === "sample" ? `${view.products.length} v10 samples (staging)` : view.source === "woocommerce" ? `${view.products.length} from WooCommerce${variableCount(view.products)}` : "None"}</dd></div>
        <div><dt>Payments</dt><dd>{view.payments.simulated ? "Simulated (staging only)" : view.payments.mode === "off" ? "Off" : view.payments.mode}</dd></div>
        <div><dt>WooCommerce</dt><dd>{view.payments.woocommerce ?? "Not connected"}</dd></div>
      </dl>
      {view.reason && <small className="ap-hint">{view.reason}</small>}
    </section>

    <section className="ap-section" aria-labelledby="as-orders"><h2 id="as-orders">Orders that need a step ({open.length})</h2>
      {open.length === 0 ? <p className="ct-muted">Nothing waiting.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Member</th><th scope="col">Order</th><th scope="col">Stage</th><th scope="col">Step</th></tr></thead>
        <tbody>{open.map(order => <tr key={order.id}>
          <td><strong>{order.displayName}</strong><small>{new Date(order.createdAt).toLocaleDateString()}{order.simulated ? " · simulated" : ""}</small></td>
          <td>{order.lines.map(l => `${l.quantity} × ${l.title}`).join(", ")}<small>GHS {order.goods} · {order.method === "pickup" ? "Pickup" : (order.deliveryOption?.name ?? "Delivery") + ": " + placeLine({ ...order, method: "delivery", phone: null, whatsapp: null })}{order.phone ? ` · ${order.phone}` : ""}{order.whatsapp && <> · <a href={"https://wa.me/" + order.whatsapp} target="_blank" rel="noreferrer">WhatsApp +{order.whatsapp}</a></>}{order.orderNumber ? ` · Medusa No. ${order.orderNumber}` : ""}{order.refunded ? ` · GHS ${order.refunded} refunded` : ""}{order.wooOrderId ? ` · WooCommerce ${order.wooOrderId}` : ""}</small></td>
          <td><span className="ct-admin-badge">{momoToCheck(order) ? "MoMo payment to check" : order.stage === "pickup" && order.readyAt ? "Ready · waiting to be collected" : order.stage === "refund-pending" && order.backend === "medusa" ? "Refund in Medusa" : STAGE[order.stage] ?? order.stage}</span>{order.checkingPayment && order.paymentRefusal ? <small>Medusa could not place this order: {order.paymentRefusal} Check Paystack for a payment and refund it there if there is one.</small> : order.note && <small>{order.note}</small>}</td>
          <td><div className="ct-admin-plan-form">
            {(order.stage === "awaiting-quote" || order.stage === "quote-expired") && <><input aria-label="Delivery quote in GHS" type="number" min={0} step="0.01" placeholder="GHS" value={quotes[order.id] ?? ""} onChange={event => setQuotes({ ...quotes, [order.id]: event.target.value })} /><button className="ct-button" type="button" disabled={busy || !quotes[order.id]} onClick={() => void step(order, "issue-quote", { amount: Number(quotes[order.id]) })}>Send quote</button></>}
            {momoToCheck(order) && <small>Check it in Medusa, under MoMo payments. This updates by itself within five minutes.</small>}
            {order.stage === "ready-to-dispatch" && <button className="ct-button" type="button" disabled={busy} onClick={() => void step(order, "dispatch")}>Mark dispatched</button>}
            {order.stage === "pickup" && !order.readyAt && <button className="ct-button" type="button" disabled={busy} onClick={() => void step(order, "ready")}>Ready to collect</button>}
            {order.stage === "needs-review" && order.backend === "medusa" && <><button className="ct-button" type="button" disabled={busy} onClick={() => void step(order, "resume")}>Paid, continue order</button><small>Or refund it in Medusa; this updates by itself.</small></>}
            {order.stage === "pickup" && <button className="ct-button" type="button" disabled={busy} onClick={() => void step(order, "collected")}>Mark collected</button>}
            {order.stage === "refund-pending" && (order.simulated ? <button className="ct-button" type="button" disabled={busy} onClick={() => void step(order, "confirm-refund")}>Confirm refund</button> : <small>Refund the full amount in {order.backend === "medusa" ? "Medusa" : "WooCommerce"}; this updates by itself.</small>)}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
    </section>

    <section className="ap-section" aria-labelledby="as-requests"><h2 id="as-requests">What members ask for</h2>
      <p className="ap-hint">Things the shop doesn’t have, or not enough of, added up. One answer goes to everybody who waits. When something from a connected store is in stock again in the number a member wants, Matlao tells them by itself. The purchasing team reads this list without names; what a member typed joins it once you choose “We’re looking for it”.</p>
      <AdminShopRequests session={session} />
    </section>

    <section className="ap-section" aria-labelledby="as-hides"><h2 id="as-hides">Hidden on Matlao</h2>
      <p className="ap-hint">Hide a product, or every product of one owner, from Matlao only: listings, product pages, the bag and checkout. Matlao can hide but never add; what may be sold is set upstream in the PIM, the Commerce Bridge and Medusa. Each hide is recorded under your name with its reason.</p>
      <AdminShopHides session={session} products={view.products} onChanged={result.reload} />
    </section>

    {admin && <><section className="ap-section" aria-labelledby="as-stores"><h2 id="as-stores">Connected stores</h2>
      <p className="ap-hint">Each WooCommerce or Medusa store connected to Matlao, what it pays (monthly fee, sale commission, per click or tracked sales) and whether it is listed. All fees are prepaid from the owner’s wallet.</p>
      <AdminStoreFees session={session} />
    </section>

    <section className="ap-section"><h2>Where the shop sells</h2>
      {toggle("officialEnabled", "Official shop open")}
      <div className="ap-rules">
        {field("officialCountries", "Shop countries", "Two-letter codes, for example GH")}
        {field("deliveryCountries", "Delivery countries")}
        {field("domains", "Domains", "Comma-separated, for example Hair")}
      </div>
      {toggle("dollarsEnabled", "Let shoppers see prices in US dollars, and name the seller")}
      <small className="ap-hint">For testing. Shoppers can look in dollars, but can only buy in cedis for now.</small>
      {toggle("pickupEnabled", "Offer pickup")}
      <div className="ap-rules">{field("pickupDesk", "Pickup desk")}{field("quoteValidityHours", "Delivery quote valid for (hours)", "1 to 720. After it the member asks again, picks up or cancels for a full refund.")}{field("feedGroupEvery", "Feed product group after every … posts", "4 to 50, or 0 to show no group in the feed.")}</div>
      <label className="ct-field">Delivery areas (one per line)<textarea rows={6} value={String(draft.deliveryAreas)} onChange={event => setDraft({ ...draft, deliveryAreas: event.target.value })} /><small className="ap-hint">Where connected stores deliver in Greater Accra. Members choose from this list. Sending to a bus station takes any town. Leave the list empty to offer pickup only. Delivery prices are set in Medusa.</small></label>
      <label className="ct-field">Shopping countries (one per line, CODE=Name)<textarea rows={3} value={String(draft.countries)} onChange={event => setDraft({ ...draft, countries: event.target.value })} /></label>
    </section>

    <section className="ap-section"><h2>FLAIROC</h2>
      {toggle("externalEnabled", "Show FLAIROC links")}
      <div className="ap-rules">{field("externalCountries", "FLAIROC countries")}{field("externalCategories", "FLAIROC categories")}</div>
      <label className="ct-field">Links (one per line: Category | Title | https://flairoc.com/…)<textarea rows={4} value={links} onChange={event => setLinks(event.target.value)} /></label>
      <small className="ap-hint">FLAIROC cards never show prices; they open FLAIROC in a new tab.</small>
      <div className="ap-save"><button className="ct-button" type="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save shop settings"}</button>
        <small>{view.updated ? `Last changed ${new Date(view.updated.at).toLocaleDateString()}` : "Defaults from the v10 prototype"}</small></div>
    </section></>}
  </div>;
}
