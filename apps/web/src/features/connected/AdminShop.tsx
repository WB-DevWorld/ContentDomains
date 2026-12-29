"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { SavedNote } from "./saved-note";
import { NumberBox, numbersReady } from "./number-box";
import { useResource } from "./resource";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import type { Catalog, Product } from "./shop-catalog";
import { AdminStoreFees } from "./AdminStoreFees";
import { AdminShopHides } from "./AdminShopHides";
import { AdminShopRequests } from "./AdminShopRequests";

// Admin > Shop (M-057), in four parts since M-185: Orders (AdminShopOrders.tsx), and here Requests,
// Hidden products and Settings. Products, prices and stock come from the connected stores.
// M-077: variable products are counted with how many variations can be bought; a variable
// product with no readable variations is not listed (see docs/BILLING-WOOCOMMERCE.md).
const variableCount = (products: Product[]) => {
  const variable = products.filter(p => p.variable);
  return variable.length ? ` (${variable.length} with options, ${variable.reduce((sum, p) => sum + (p.variations?.length ?? 0), 0)} variations)` : "";
};
type Settings = Catalog["settings"];
type View = { settings: Settings; updated: { by: string | null; at: string } | null; products: Product[]; source: string; reason: string | null; payments: { mode: string; simulated: boolean; woocommerce: string | null } };
const csv = (list: string[]) => list.join(", ");
const parse = (value: string) => value.split(/[\s,]+/).map(item => item.trim()).filter(Boolean);
export function NotForYou() {
  return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
}

/** Admin > Shop > Requests: what members ask for (M-182). */
export function AdminShopAsked({ embedded: _ }: { embedded?: boolean }) {
  return <AccountRequired><Asked /></AccountRequired>;
}
function Asked() {
  const { session } = useSession();
  if (!session) return <Loading text="Checking your account…" />;
  if (!hasDuty(session, "shop.orders")) return <NotForYou />;
  return <><p className="ap-hint">Things the shop doesn’t have, or not enough of, added up. One answer goes to everybody who waits. The purchasing team never sees names; what a member typed goes to them once you choose “We’re looking for it”.</p>
    <AdminShopRequests session={session} /></>;
}

/** Admin > Shop > Hidden products (M-130). */
export function AdminShopHidden({ embedded: _ }: { embedded?: boolean }) {
  return <AccountRequired><Hidden /></AccountRequired>;
}
function Hidden() {
  const { session } = useSession();
  const allowed = hasDuty(session, "shop.orders");
  const result = useResource<View>(allowed ? "/api/admin/shop" : null, viewerScope(session));
  if (!session) return <Loading text="Checking your account…" />;
  if (!allowed) return <NotForYou />;
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!result.data) return <Loading text="Opening products…" />;
  return <><p className="ap-hint">Hide a product, or every product of one owner, from Matlao only: listings, product pages, the bag and checkout. Matlao can hide but never add; what may be sold is set upstream in the PIM, the Commerce Bridge and Medusa. Each hide is recorded under your name with its reason.</p>
    <AdminShopHides session={session} products={result.data.products} onChanged={result.reload} /></>;
}

/** Admin > Shop > Settings: where the shop sells, connected stores and FLAIROC. Admins only. */
export default function AdminShopSettings({ embedded: _ }: { embedded?: boolean }) {
  return <AccountRequired><SettingsForm /></AccountRequired>;
}

function SettingsForm() {
  const { session } = useSession();
  const admin = session?.capabilities.platformSettings === true;
  const result = useResource<View>(admin ? "/api/admin/shop" : null, viewerScope(session));
  const [draft, setDraft] = useState<Record<string, string | boolean> | null>(null);
  const [links, setLinks] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const s = result.data?.settings;
    if (!s) return;
    setDraft({ officialEnabled: s.officialEnabled, officialCountries: csv(s.officialCountries), deliveryCountries: csv(s.deliveryCountries), pickupEnabled: s.pickupEnabled, pickupDesk: s.pickupDesk, externalEnabled: s.externalEnabled, externalCountries: csv(s.externalCountries), externalCategories: s.externalCategories.join(", "), domains: s.domains.join(", "), countries: Object.entries(s.countries).map(([code, name]) => `${code}=${name}`).join("\n"), quoteValidityHours: String(s.quoteValidityHours ?? 72), feedGroupEvery: String(s.feedGroupEvery ?? 12), deliveryAreas: (s.deliveryAreas ?? []).join("\n"), dollarsEnabled: s.dollarsEnabled === true });
    setLinks(s.externalProducts.map(p => `${p.category} | ${p.title} | ${p.url}`).join("\n"));
  }, [result.data]);

  if (!session) return <Loading text="Checking your account…" />;
  if (!admin) return <NotForYou />;
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  const view = result.data;
  if (!view || !draft) return <Loading text="Opening the settings…" />;

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function save() {
    if (!numbersReady()) return;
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
  const field = (key: string, label: string, hint?: string) => <label className="ct-field">{label}<input value={String(draft[key])} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />{hint && <small className="ap-hint">{hint}</small>}</label>;
  const number = (key: string, label: string, max: number, hint: string) => <label className="ct-field">{label}<NumberBox max={max} value={String(draft[key])} onText={value => setDraft({ ...draft, [key]: value })} /><small className="ap-hint">{hint}</small></label>;
  const toggle = (key: string, label: string) => <label className="ap-switch"><input type="checkbox" checked={draft[key] === true} onChange={event => setDraft({ ...draft, [key]: event.target.checked })} /> {label}</label>;

  return <div className="ap-page">
    <p className="ap-hint">Changes need you to confirm it’s you and are recorded under your name. Products, prices and stock come from the connected stores.</p>
    <SavedNote issue={issue} receipt={receipt} />

    <section className="ap-section"><h2>Catalogue</h2>
      <dl className="ap-facts">
        <div><dt>Products</dt><dd>{view.source === "sample" ? `${view.products.length} v10 samples (staging)` : view.source === "woocommerce" ? `${view.products.length} from WooCommerce${variableCount(view.products)}` : "None"}</dd></div>
        <div><dt>Payments</dt><dd>{view.payments.simulated ? "Simulated (staging only)" : view.payments.mode === "off" ? "Off" : view.payments.mode}</dd></div>
        <div><dt>WooCommerce</dt><dd>{view.payments.woocommerce ?? "Not connected"}</dd></div>
      </dl>
      {view.reason && <small className="ap-hint">{view.reason}</small>}
    </section>

    <section className="ap-section" aria-labelledby="as-stores"><h2 id="as-stores">Connected stores</h2>
      <p className="ap-hint">Each WooCommerce or Medusa store connected to Matlao, what it pays (monthly fee, sale commission, per click or tracked sales) and whether it is listed. All fees are prepaid from the owner’s wallet.</p>
      <AdminStoreFees session={session} />
    </section>

    <section className="ap-section"><h2>Where the shop sells</h2>
      <p className="ap-hint">These settings say what can be bought where. To hide the whole Shop from people, use <Link className="ct-text-link" href="/admin/shop/availability/">Availability</Link>.</p>
      {toggle("officialEnabled", "Official shop open")}
      <div className="ap-rules">
        {field("officialCountries", "Shop countries", "Two-letter codes, for example GH")}
        {field("deliveryCountries", "Delivery countries")}
        {field("domains", "Domains", "Comma-separated, for example Hair")}
      </div>
      {toggle("dollarsEnabled", "Let shoppers see prices in US dollars, and name the seller")}
      <small className="ap-hint">For testing. Shoppers can look in dollars, but can only buy in cedis for now.</small>
      {toggle("pickupEnabled", "Offer pickup")}
      <div className="ap-rules">{field("pickupDesk", "Pickup desk")}{number("quoteValidityHours", "Delivery quote valid for (hours)", 720, "1 to 720. After it the member asks again, picks up or cancels for a full refund.")}{number("feedGroupEvery", "Feed product group after every … posts", 50, "4 to 50, or 0 to show no group in the feed.")}</div>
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
    </section>
  </div>;
}
