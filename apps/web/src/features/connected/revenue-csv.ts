// Admin › Revenue as CSV for accounting (M-078), built in the browser from the report the
// page already shows. One section per table, each with its own header row; amounts are
// plain numbers with two decimals and their currency in its own column, never added
// across currencies. Days are UTC, as on the page.

type Totals = { currency: string; plans: number; goods: number; delivery: number; refunds: number; net: number };
type DayRow = { day: string; currency: string; plans: number; goods: number; delivery: number; refunds: number };
type Aside = { stream: string; currency: string; amount: number; count: number };
type CampaignRow = { bucket: string; currency: string; campaigns: number; paid: number; refunded: number; refundDue: number; net: number };
type CampaignDay = { day: string; currency: string; campaignsPaid: number; refundsMade: number; paid: number; refunded: number; net: number };
export type RevenueCsvReport = {
  range: { from: string; to: string; timezone: string };
  payments: { mode: string; note: string | null };
  revenue: Totals[]; byDay: DayRow[]; simulated: Aside[]; excluded: Aside[]; held: { currency: string; amount: number; count: number }[];
  flairoc: { note: string; clicks: number; byProduct: { product: string; title: string; total: number; surfaces: Record<string, number> }[] };
  funnel: { productImpressions: number; productViews: number; bagAdds: number; checkoutStarts: number; paidOrders: number; simulatedPaidOrders: number };
  campaigns: { note: string; rows?: CampaignRow[]; byDay?: CampaignDay[] };
  costs: string;
};

/** RFC 4180 quoting; text starting with = + - @ (other than a plain number) gets a leading ' so spreadsheets never run it as a formula. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? String(value) : value;
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
const money = (value: number) => value.toFixed(2);
const BUCKET: Record<string, string> = { counted: "Members", simulated: "Simulated (not money)", excluded: "Staff and curated (not counted)" };

export function revenueCsv(report: RevenueCsvReport): string {
  const rows: (string | number | null)[][] = [];
  const section = (title: string, header: string[], body: (string | number | null)[][]) => { rows.push([title], header, ...body, []); };
  rows.push(["Matlao revenue report", `${report.range.from} to ${report.range.to}`, `Days in ${report.range.timezone}`]);
  if (report.payments.note) rows.push([report.payments.note]);
  rows.push([report.costs], []);
  section("Verified revenue", ["Currency", "Plans", "Shop goods", "Delivery", "Refunds", "Net"],
    report.revenue.map(t => [t.currency, money(t.plans), money(t.goods), money(t.delivery), money(t.refunds), money(t.net)]));
  section("By day", ["Day", "Currency", "Plans", "Shop goods", "Delivery", "Refunds"],
    report.byDay.map(d => [d.day, d.currency, money(d.plans), money(d.goods), money(d.delivery), money(d.refunds)]));
  section("Campaigns", ["Kind", "Currency", "Campaigns", "Paid", "Refunded", "Net", "Refunds still owed"],
    (report.campaigns.rows ?? []).map(r => [BUCKET[r.bucket] ?? r.bucket, r.currency, r.campaigns, money(r.paid), money(r.refunded), money(r.net), money(r.refundDue)]));
  section("Campaigns by day (members)", ["Day", "Currency", "Campaigns paid", "Refunds made", "Paid", "Refunded", "Net"],
    (report.campaigns.byDay ?? []).map(d => [d.day, d.currency, d.campaignsPaid, d.refundsMade, money(d.paid), money(d.refunded), money(d.net)]));
  section("Not counted: simulated", ["Stream", "Currency", "Amount", "Count"], report.simulated.map(a => [a.stream, a.currency, money(a.amount), a.count]));
  section("Not counted: staff and curated", ["Stream", "Currency", "Amount", "Count"], report.excluded.map(a => [a.stream, a.currency, money(a.amount), a.count]));
  section("Plan money held for a person", ["Currency", "Amount", "Invoices"], report.held.map(h => [h.currency, money(h.amount), h.count]));
  const f = report.funnel;
  section("Shop funnel (counts)", ["Product impressions", "Product views", "Bag adds", "Checkout starts", "Paid orders", "Simulated paid orders"],
    [[f.productImpressions, f.productViews, f.bagAdds, f.checkoutStarts, f.paidOrders, f.simulatedPaidOrders]]);
  section("FLAIROC outbound clicks (" + report.flairoc.note + ")", ["Product", "Title", "Clicks"], report.flairoc.byProduct.map(p => [p.product, p.title, p.total]));
  return rows.map(row => row.map(csvCell).join(",")).join("\r\n");
}

export const revenueCsvName = (report: RevenueCsvReport) => `matlao-revenue-${report.range.from}-to-${report.range.to}.csv`;
