import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { readNumber } from "../src/features/connected/number-box-rules.ts";
import { readQuantity } from "../src/features/connected/shop-requests.ts";
import { budgetMinor } from "../src/features/connected/promotion-rules.ts";
import { needsDecision } from "../src/features/connected/booking-words.ts";

const dir = new URL("../src/features/connected/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), "utf8");

test("a number box reads what people mean and refuses what is unclear (M-196)", () => {
  const value = (text: string, rules = {}) => { const got = readNumber(text, rules); return got.issue ? "refused" : got.value; };
  assert.equal(value("12"), 12);
  assert.equal(value(" 1,250 "), 1250);
  assert.equal(value("1,250.50", { decimals: 2 }), 1250.5);
  assert.equal(value("12.50", { decimals: 2 }), 12.5);
  assert.equal(value("12.00"), 12, "a whole number may be written with zeros after the point");
  // The browser's own box saved these as 1250, 25, 5 and 0.
  assert.equal(value("12,50", { decimals: 2 }), "refused");
  assert.equal(value("2,5"), "refused");
  // No thousands start with 0: a rate of "0,065" was 65.
  assert.equal(value("0,065", { decimals: 6 }), "refused");
  assert.equal(value("0,500", { decimals: 2 }), "refused");
  assert.equal(budgetMinor("0,500"), null);
  assert.equal(value("-5"), "refused");
  assert.equal(value(""), "refused");
  assert.equal(value("", { optional: true }), null, "an empty box is an answer only where the page says so");
  assert.equal(value("1e3"), "refused");
  assert.equal(value("12.5"), "refused");
  assert.equal(value("12.505", { decimals: 2 }), "refused");
  assert.equal(value("0", { min: 1 }), "refused");
  assert.equal(value("1,001", { max: 1000 }), "refused");
  assert.match(readNumber("12,50", { decimals: 2 }).issue, /12\.50/);
  assert.match(readNumber("1,001", { max: 1000 }).issue, /1,000 or less/);
});

test("amounts members type follow the same rule", () => {
  assert.equal(readQuantity("1,5"), null);
  assert.equal(readQuantity("1,000"), 1000);
  assert.equal(budgetMinor("1,200"), 120_000);
  assert.equal(budgetMinor("12,50"), null);
});

test("no page uses the browser's own number box", () => {
  const files = readdirSync(dir).filter(name => name.endsWith(".tsx") && read(name).includes('type="number"'));
  assert.deepEqual(files, []);
  // A page that saves without a form has to ask before it sends anything.
  for (const name of ["AdminPlans", "AdminStoreFees", "AdminBookings", "AdminPromotions", "AdminAds", "AdminShop"]) assert.match(read(name + ".tsx"), /numbersReady\(\)/, name);
});

test("staff see a refund Paystack could not pay out, and not every refund on its way", () => {
  const at = (refundStatus: string, refundNote: string | null = null, status = "declined") => needsDecision({ status, refundStatus, refundNote });
  assert.equal(at("requested", "Needs staff: Paystack could not pay this refund out."), true);
  assert.equal(at("requested", "Paystack refund pending."), false);
  assert.equal(at("requested"), false);
  assert.equal(at("failed"), true);
  assert.equal(at("due"), true);
  assert.equal(at("none", null, "disputed"), true);
  assert.equal(at("refunded"), false);
  // The page reads the start of the server's note, so the two must agree.
  const server = readFileSync(new URL("../../api/src/bookings/booking.service.ts", import.meta.url), "utf8");
  assert.match(server, /REFUND_NEEDS_ATTENTION_NOTE = 'Needs staff/);
});

test("a private collection link opens its posts, and a kept service is edited, not added again", () => {
  assert.match(read("ProfilePortfolio.tsx"), /postPath\(post, linkKey\)[\s\S]*<PostActions post=\{post\} linkKey=\{linkKey\}/);
  assert.match(read("Destinations.tsx"), /<CollectionPostGrid posts=\{result\.items\} linkKey=/);
  assert.match(read("OwnOfferings.tsx"), /const existing = kept \?\? given/);
});
