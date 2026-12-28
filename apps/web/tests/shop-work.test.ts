import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { ANSWER_EFFECT, SHOWS, dueWords, eventWords, numberDoubt, orderName, orderPath, orderSteps, ordersPath, orderWork, pressFailed, requestWork, standing, type AdminOrder } from "../src/features/connected/shop-work.ts";
import { dueText } from "../src/features/connected/shop-journey.ts";

// M-185: every order says where it stands, what to do now and what a press does.
const order = (more: Partial<AdminOrder>): AdminOrder => ({
  id: "0a1b2c3d-0000-4000-8000-000000000000", displayName: "Ama", stage: "ready-to-dispatch", task: null, method: "delivery", area: "Osu", lines: [], goods: 20, currency: "GHS", quote: 30, quoteExpiresAt: null, amountDue: 50, refund: null, refunded: 0, simulated: false,
  note: null, createdAt: "2026-12-26T08:00:00Z", goodsPaidAt: null, backend: "medusa", wooOrderId: null, orderNumber: "101", phone: null, whatsapp: null, address: "1 Ring Rd", readyAt: null, collectBy: null, deliveredAt: null, checkingPayment: false, paymentRefusal: null, payment: null, deliveryOption: null, ...more });
const now = (more: Partial<AdminOrder>) => orderSteps(order(more)).map(step => (step.state === "now" ? "*" : step.state === "done" ? "+" : "") + step.label).join(" ");

test("the way of an order is named, and it is at one place on it", () => {
  assert.equal(now({}), "+Ordered +Paid *Sent Delivered");
  assert.equal(now({ stage: "dispatched" }), "+Ordered +Paid +Sent *Delivered");
  assert.equal(now({ stage: "dispatched", deliveredAt: "x" }), "+Ordered +Paid +Sent +Delivered");
  assert.equal(now({ method: "pickup", stage: "awaiting-payment" }), "+Ordered *Paid Packed Collected");
  assert.equal(now({ method: "pickup", stage: "pickup" }), "+Ordered +Paid *Packed Collected");
  assert.equal(now({ method: "pickup", stage: "pickup", readyAt: "x" }), "+Ordered +Paid +Packed *Collected");
  assert.equal(now({ method: "pickup", stage: "collected" }), "+Ordered +Paid +Packed +Collected");
  assert.equal(now({ stage: "needs-review" }), "+Ordered +Paid *Decision Sent Delivered");
  assert.equal(now({ stage: "refund-pending" }), "+Ordered +Paid *Refunded");
  assert.equal(now({ stage: "cancelled" }), "+Ordered +Closed");
  assert.equal(now({ stage: "cancelled", task: "person" }), "+Ordered *Payment checked Closed");
  assert.equal(now({ backend: "woocommerce", stage: "quote-expired" }), "+Ordered +Goods paid *Delivery paid Sent");
  assert.equal(now({ backend: "woocommerce" }), "+Ordered +Goods paid +Delivery paid *Sent");
});

test("every task says what to do, and every press says first what it does", () => {
  const cases: [Partial<AdminOrder>, string | undefined][] = [
    [{ task: "send" }, "dispatch"], [{ task: "prepare", stage: "pickup", method: "pickup" }, "ready"], [{ task: "quote", stage: "awaiting-quote", backend: "woocommerce" }, "issue-quote"],
    [{ task: "person", stage: "needs-review" }, "resume"], [{ task: "person", stage: "needs-review", refunded: 5 }, undefined], [{ task: "person", stage: "needs-review", area: "" }, undefined], [{ task: "person", stage: "needs-review", backend: "woocommerce" }, undefined], [{ task: "person", stage: "cancelled", paymentRefusal: "Sold out." }, undefined], [{ task: "person", stage: "awaiting-payment", paymentRefusal: "Not enough stock available for item iitem_1" }, undefined],
    [{ task: "momo", stage: "awaiting-payment" }, undefined], [{ task: "refund", stage: "refund-pending" }, undefined], [{ task: "refund", stage: "refund-pending", simulated: true }, "confirm-refund"],
    [{ stage: "pickup", method: "pickup", readyAt: "x" }, "collected"],
  ];
  for (const [more, action] of cases) {
    const work = orderWork(order(more));
    assert.equal(work.act?.action, action, JSON.stringify(more)); assert.ok(work.title && work.how.length);
    if (work.act) assert.ok(work.act.effect.length > 20 && work.act.done);
    else assert.ok(work.open || more.stage === "cancelled" || /Paystack/.test(work.title) || more.backend === "woocommerce", "the way on is outside Matlao and named");
  }
  for (const stage of ["awaiting-payment", "quote-ready", "delivery-due", "dispatched", "collected", "refunded", "cancelled"]) { const work = orderWork(order({ stage })); assert.ok(work.how.length && !work.act, stage); }
  assert.match(orderWork(order({ task: "person", stage: "needs-review" })).how.join(" "), /already have refunded this payment there/);
  assert.doesNotMatch(orderWork(order({ task: "person", stage: "needs-review", payment: "momo" })).how.join(" "), /Paystack/);
  const soldOut = orderWork(order({ task: "person", stage: "awaiting-payment", paymentRefusal: "Not enough stock available for item iitem_1" }));
  assert.match(soldOut.how[0]!, /sold out while Ama was paying/); assert.doesNotMatch(soldOut.how.join(" "), /iitem/);
  assert.match(orderWork(order({ task: "refund", stage: "refund-pending", refund: 12.5 })).title, /GHS 12\.50/);
  assert.match(orderWork(order({ task: "momo", stage: "awaiting-payment" })).how[0]!, /GHS 50\.00/);
});

test("only a refusal is certain to have changed nothing", () => {
  assert.match(pressFailed(409), /Nothing was changed/);
  for (const status of [0, 500, 503, undefined]) assert.match(pressFailed(status), /not certain/, String(status));
});

test("the way back keeps the list as it was left", () => {
  assert.equal(ordersPath(), "/admin/shop/"); assert.equal(ordersPath({ show: "send" }, "x"), "/admin/shop/?show=send#order-x");
  assert.equal(ordersPath({ show: "nonsense" }), "/admin/shop/"); assert.equal(ordersPath({ show: "send", find: "Ama & Co" }), "/admin/shop/?find=Ama+%26+Co");
  assert.equal(orderPath("x", { show: "waiting" }), "/admin/shop/order/?id=x&show=waiting"); assert.equal(orderPath("x"), "/admin/shop/order/?id=x");
  assert.ok(SHOWS.includes("all"));
  assert.equal(orderName(order({})), "Order No. 101"); assert.equal(orderName(order({ orderNumber: null })), "Order 0A1B2C3D");
  assert.equal(standing(order({ stage: "pickup", readyAt: "x" })), "Waiting to be collected");
});

test("history names staff, the member, or the shop's own system", () => {
  const at = "2026-12-26T08:00:00Z";
  assert.equal(eventWords({ at, action: "ready", to: "pickup", by: "Sena", self: false }, "Ama"), "Ready to collect, Sena");
  assert.equal(eventWords({ at, action: "accept-quote", to: "delivery-due", by: null, self: false }, "Ama"), "Accepted the delivery price, Ama");
  assert.equal(eventWords({ at, action: null, to: "dispatched", by: null, self: true }, "Ama"), "Sent, by itself");
});

test("a request says what to do about it and suggests the answer that fits", () => {
  const topic = (more: object) => ({ productId: null, status: "open" as const, businessPeople: 0, quantity: 5, needsAnswer: true, purchasing: null, ...more });
  const line = (status: string) => ({ reference: "m_1", status, expectedBy: null, refused: false, unsure: false, missing: 0, stuck: 0 });
  assert.match(requestWork(topic({ purchasing: { ...line("arrived"), stuck: 5 } })).now, /^5 came more than a day ago.*sold to others, ask for them again/);
  assert.match(requestWork(topic({ purchasing: { ...line("on_order"), refused: true, stuck: 5 } })).now, /can be bought in the shop now, tell them/, "also behind a line that is refused");
  assert.equal(requestWork(topic({})).answer, "sourcing");
  assert.equal(requestWork(topic({ status: "sourcing", purchasing: line("arrived") })).answer, "available");
  assert.equal(requestWork(topic({ purchasing: line("closed") })).answer, "declined");
  assert.match(requestWork(topic({ purchasing: line("unknown") })).now, /deleted/);
  assert.match(requestWork(topic({ purchasing: { ...line("arrived"), unsure: true } })).now, /type the number here/);
  assert.match(requestWork(topic({ status: "sourcing", needsAnswer: false, purchasing: { ...line("on_order"), refused: true } })).now, /ask purchasing why/, "a refusal is never “nothing to do”");
  assert.match(requestWork(topic({ purchasing: { ...line("new"), refused: true } })).now, /ask purchasing why/, "also while it counts as waiting for staff");
  // The answer goes to everybody, so a part that does not come is never answered with "we can't get it" by default.
  const part = requestWork(topic({ purchasing: { ...line("closed"), missing: 2 } })); assert.match(part.now, /closed 2 of the 5 wanted/); assert.equal(part.answer, "sourcing");
  assert.match(requestWork(topic({ purchasing: { ...line("unknown"), missing: 2 } })).now, /no longer has 2 of the 5/);
  assert.match(requestWork(topic({ purchasing: { ...line("closed"), missing: 2, stuck: 3 } })).now, /closed 2 of the 5.*Another 3 came/);
  assert.equal(requestWork(topic({ purchasing: { ...line("closed"), missing: 5 } })).answer, "declined");
  assert.equal(numberDoubt(5, 5), null); assert.match(numberDoubt(50, 5)!, /You typed 50, and people wait for 5\./);
  assert.match(requestWork(topic({ productId: "x", needsAnswer: false })).now, /Nothing to do/);
  assert.equal(Object.keys(ANSWER_EFFECT).length, 3);
});

test("the Shop page has four parts, each with its own address", () => {
  const hub = readFileSync(new URL("../src/features/connected/AdminHub.tsx", import.meta.url), "utf8");
  for (const part of ["", "requests/", "hidden/", "settings/"]) { assert.ok(hub.includes(`href: "/admin/shop/${part}"`), part); assert.ok(existsSync(new URL(`../src/app/admin/shop/${part}page.tsx`, import.meta.url)), part); }
  assert.match(hub, /settings\/", label: "Settings", admin: true/);
});

test("the promised day: late only while the parcel is still here, and never promised again once it passed", () => {
  const due = { date: "2026-12-29", words: "tomorrow, Tuesday 29 December", passed: false };
  const over = { date: "2026-12-29", words: "on Tuesday 29 December", passed: true };
  assert.equal(dueWords(order({ due })), "Due tomorrow, Tuesday 29 December");
  assert.equal(dueWords(order({ due: over })), "Late: was due on Tuesday 29 December");
  assert.equal(dueWords(order({ due: over, stage: "dispatched" })), "Was due on Tuesday 29 December, not recorded as delivered");
  assert.equal(dueWords(order({ due: null })), ""); assert.equal(dueWords(order({})), "");
  assert.equal(dueText(due), "It should arrive tomorrow, Tuesday 29 December."); assert.equal(dueText(over), "It was due on Tuesday 29 December.");
});
