import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { NO_DETAILS, checkoutOptionsPath, deliveryBody, detailsFrom, linePrice, missingPart, openStep, payNow, placeLine, sellerFromSearch, soldNoLonger, stepFromSearch, stepPath, type DeliveryChoice } from "../src/features/connected/shop-delivery.ts";
import { EMPTY_DRAFT, afterPayment, clearDrafts, clock, isTransactionId, keepDraft, nextAsk, readDraft } from "../src/features/connected/shop-momo.ts";

// M-151: delivery choices in the bag and the MoMo page.
const choice = (kind: DeliveryChoice["kind"], price = 80): DeliveryChoice => ({ code: kind === "pickup" ? "pickup" : "delivery-" + kind, kind, method: kind === "pickup" ? "pickup" : "delivery", title: kind, description: "", price });
const full = { area: "Labone", address: "12 Palm Street", town: "Tamale", station: "VIP, Circle", phone: "024 123 4567" };

/** What the member is told is missing, or "" when delivery is settled. */
const missingDetail = (...of: Parameters<typeof missingPart>) => missingPart(...of)?.text ?? "";

test("prices are asked again after every change to the bag, and not for the same bag in another order", () => {
  const a = { productId: "med-cetech-variant_A", quantity: 1 }; const b = { productId: "med-cetech-variant_B", quantity: 2 };
  assert.equal(checkoutOptionsPath("cetech", [a, b]), checkoutOptionsPath("cetech", [b, a]));
  assert.notEqual(checkoutOptionsPath("cetech", [a, b]), checkoutOptionsPath("cetech", [{ ...a, quantity: 2 }, b]));
  assert.notEqual(checkoutOptionsPath("cetech", [a, b]), checkoutOptionsPath("cetech", [a]));
});

test("each choice asks only for what it needs, and says what is missing", () => {
  assert.match(missingDetail(undefined, full, ["Labone"]), /Choose how/);
  for (const kind of ["same-day", "next-day", "station", "pickup"] as const) assert.equal(missingDetail(choice(kind), full, ["Labone"]), "");
  assert.equal(missingDetail(choice("pickup"), NO_DETAILS, []), "", "a pickup needs nothing");
  assert.match(missingDetail(choice("pickup"), { ...NO_DETAILS, phone: "12" }, []), /leave it empty/);
  assert.match(missingDetail(choice("same-day"), { ...full, area: "Tamale" }, ["Labone"]), /area/);
  assert.equal(missingDetail(choice("station"), { ...full, area: "" }, []), "", "any town, listed or not");
  assert.match(missingDetail(choice("station"), { ...full, station: "" }, []), /bus station/);
});

test("checkout sends the choice, the price shown and only its own details", () => {
  assert.deepEqual(deliveryBody(choice("station", 30), full), { method: "delivery", country: "GH", deliveryOption: "delivery-station", deliveryPrice: 30, accept: true, area: "Tamale", address: "VIP, Circle", phone: "024 123 4567" });
  assert.equal("address" in deliveryBody(choice("pickup", 0), full), false);
  assert.equal(deliveryBody(choice("station", 30), full, 1030).total, 1030);
  assert.equal("deliveryDay" in deliveryBody(choice("station", 30), full), false);
  assert.equal((deliveryBody({ ...choice("next-day", 50), day: "2026-12-28" }, full) as { deliveryDay?: string }).deliveryDay, "2026-12-28");
});

test("a repeat order starts from the last one, keeping a station apart from a street", () => {
  const read = detailsFrom([
    { method: "delivery", area: "Tamale", address: "VIP, Circle", phone: "+233241234567", deliveryOption: { code: "delivery-station", name: "" } },
    { method: "delivery", area: "Labone", address: "12 Palm Street", phone: "+233200000000" }]);
  assert.equal(read.choice, "delivery-station");
  assert.deepEqual(read.details, { area: "Labone", address: "12 Palm Street", town: "Tamale", station: "VIP, Circle", phone: "+233241234567" });
  assert.match(placeLine({ method: "delivery", area: "Tamale", address: "VIP, Circle", phone: "+233241234567", deliveryOption: { code: "delivery-station", name: "" } }), /VIP, Circle station to Tamale · The station calls/);
  assert.equal(placeLine({ method: "delivery", area: "Labone", address: "12 Palm Street" }), "12 Palm Street, Labone");
});

test("the MoMo clock and when the page asks again", () => {
  assert.equal(clock(845), "14:05"); assert.equal(clock(-3), "0:00");
  assert.equal(nextAsk("awaiting_payment", 900), 30_000);
  assert.equal(nextAsk("awaiting_payment", 305), 6_000, "just after five minutes left, when more time can be added");
  assert.equal(nextAsk("awaiting_payment", 4), 5_000); assert.equal(nextAsk("awaiting_payment", 0), 10_000);
  assert.equal(nextAsk("submitted", 0), 30_000); assert.equal(nextAsk("confirmed", 0), 30_000, "until the order itself has moved on");
  assert.equal(isTransactionId(" 1234 567 "), true); assert.equal(isTransactionId("12345"), false);
});

test("a member never reads a note meant for staff, and a paid order says so", () => {
  assert.doesNotMatch(afterPayment({ stage: "needs-review", note: "Medusa shows GHS 0.00 taken" }), /Medusa/);
  assert.doesNotMatch(afterPayment({ stage: "cancelled", note: "The commerce service could not create the order (cart x)." }), /cart/);
  assert.match(afterPayment({ stage: "pickup", goodsPaidAt: "2026-12-23T10:00:00Z" }), /nothing more to pay/);
  assert.equal(afterPayment({ stage: "cancelled", note: "The shop cancelled this order.", momoExpiresAt: "2026-12-23T10:00:00Z" }), "The shop cancelled this order.");
});

test("the form is kept in this tab until it is sent, and a broken store never breaks the page", () => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } });
  const draft = { transactionId: "123", screenshot: "data:image/jpeg;base64,AA", name: "a.png" };
  keepDraft("o1", draft); assert.deepEqual(readDraft("o1"), draft); assert.deepEqual(readDraft("o2"), EMPTY_DRAFT);
  keepDraft("o1", EMPTY_DRAFT); assert.equal(kept.size, 0);
  kept.set("matlao:momo:o3", JSON.stringify({ screenshot: "https://elsewhere.example/x.png" })); assert.equal(readDraft("o3").screenshot, "");
  const tab: Record<string, unknown> = { "matlao:momo:o1": "x", "matlao.other": "y" };
  Object.defineProperty(tab, "removeItem", { value: (k: string) => { delete tab[k]; } });
  Object.assign(globalThis, { sessionStorage: tab }); clearDrafts(); assert.deepEqual(Object.keys(tab), ["matlao.other"], "signing out leaves no payment form");
  Object.assign(globalThis, { sessionStorage: { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } } });
  keepDraft("o1", draft); assert.deepEqual(readDraft("o1"), EMPTY_DRAFT);
});

test("checkout is three steps, each with its own address", () => {
  for (const step of ["bag", "delivery", "pay"] as const) assert.equal(stepFromSearch(new URL(stepPath(step), "https://matlao.com").search), step);
  assert.equal(stepFromSearch("?step=done"), "bag", "an unknown step opens the bag");
  assert.equal(openStep("pay", false), "delivery", "nobody pays before delivery is settled");
  assert.equal(openStep("pay", true), "pay");
  assert.equal(openStep("bag", false), "bag");
});

test("what is missing names its field, in the order the fields are shown", () => {
  const areas = ["Labone"];
  assert.equal(missingPart(undefined, NO_DETAILS, areas)?.field, "choice");
  assert.equal(missingPart(choice("next-day"), NO_DETAILS, areas)?.field, "area");
  assert.equal(missingPart(choice("next-day"), { ...NO_DETAILS, area: "Labone" }, areas)?.field, "address");
  assert.equal(missingPart(choice("next-day"), { ...NO_DETAILS, area: "Labone", address: "12 Palm Street" }, areas)?.field, "phone");
  assert.equal(missingPart(choice("station"), NO_DETAILS, areas)?.field, "town");
  assert.equal(missingPart(choice("station"), { ...NO_DETAILS, town: "Tamale" }, areas)?.field, "station");
  assert.equal(missingPart(choice("pickup"), NO_DETAILS, areas), null);
});

test("Paystack opens straight away only for the exact total the member agreed to", () => {
  const order = { payment: "paystack", backend: "medusa", stage: "awaiting-payment", goodsPaymentUrl: "https://checkout.paystack.com/abc", amountDue: 1390 };
  assert.equal(payNow(order, 1390), order.goodsPaymentUrl);
  assert.equal(payNow(order, 1340), null, "a different total is shown on the order first");
  assert.equal(payNow({ ...order, amountDue: null }, 1390), null);
  assert.equal(payNow({ ...order, payment: "momo" }, 1390), null);
  assert.equal(payNow({ ...order, backend: "woo" }, 1390), null);
  assert.equal(payNow({ ...order, stage: "needs-review" }, 1390), null);
  assert.equal(payNow({ ...order, goodsPaymentUrl: "javascript:alert(1)" }, 1390), null);
});

test("a refresh keeps the shop being paid", () => {
  const search = new URL(stepPath("pay", "cetech"), "https://matlao.com").search;
  assert.equal(stepFromSearch(search), "pay");
  assert.equal(sellerFromSearch(search), "cetech");
  assert.equal(stepPath("bag"), "/shop/bag/");
  assert.equal(sellerFromSearch(""), "");
});

test("only the button moves checkout forward: the page takes the earlier step as its own", () => {
  // The rule behind it is in openStep; this keeps the page from leaving the address and step ahead of what is shown,
  // which moved members on to Pay at the fifth letter of their address.
  const shop = readFileSync(new URL("../src/features/connected/Shop.tsx", import.meta.url), "utf8");
  assert.match(shop, /if \(at === step\) return;\s+setStep\(at\);\s+history\.replaceState\(null, "", stepPath\(at, from\)\)/);
});

test("M-158: a bag line shows the shop's own amount, only for the number it was priced for", () => {
  const offer = { options: [], momo: false, goods: 2700, lines: [{ productId: "a", quantity: 3, amount: 2700 }, { productId: "b", quantity: 3, amount: 20 }] };
  assert.deepEqual(linePrice(offer, { productId: "a", quantity: 3, unitPrice: 1000 }), { amount: 2700, each: 900 });
  assert.deepEqual(linePrice(offer, { productId: "b", quantity: 3, unitPrice: 7 }), { amount: 20, each: null }, "GHS 20 for three has no exact price each");
  assert.deepEqual(linePrice(offer, { productId: "a", quantity: 2, unitPrice: 1000 }), { amount: 2000, each: 1000 }, "while new prices load");
  assert.deepEqual(linePrice(null, { productId: "a", quantity: 2, unitPrice: 1000 }), { amount: 2000, each: 1000 });
});

test("M-158: an item that left the shop is named, whether the shop refused it or priced the bag without it", () => {
  const lines = [{ productId: "a", title: "Drill" }, { productId: "b", title: "Scarf" }];
  const offer = (ids: string[]) => ({ options: [], momo: false, lines: ids.map(productId => ({ productId, quantity: 1, amount: 5 })) });
  assert.equal(soldNoLonger({ data: null, error: "Scarf is no longer sold here. Remove it from your bag to continue." }, lines), "Scarf is no longer sold here. Remove it from your bag to continue.");
  assert.equal(soldNoLonger({ data: offer(["a"]), error: "" }, lines), "Scarf is no longer sold here. You can still buy the rest of your bag.");
  assert.equal(soldNoLonger({ data: offer(["a", "b"]), error: "" }, lines), "");
  assert.equal(soldNoLonger({ data: { options: [], momo: false, lines: null }, error: "" }, lines), "", "a shop that names no lines says nothing about them");
  assert.equal(soldNoLonger({ data: null, error: "The shop did not answer." }, lines), "");
});
