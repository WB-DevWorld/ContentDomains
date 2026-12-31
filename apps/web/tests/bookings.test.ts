import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// M-133: bookings with a seller-set booking fee and Matlao's new-client fee.
const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("service cards ask once per list which services take bookings, and Book links to /book/", () => {
  const shared = read("features/connected/bookings-shared.tsx");
  const offerings = read("features/connected/Offerings.tsx");
  assert.match(shared, /"\/api\/bookings\/options\?ids="/);
  assert.match(shared, /slice\(0, 50\)/);
  assert.match(shared, /href=\{bookPath\(offering, \{ linkKey \}\)\}/);
  assert.match(shared, /session\?\.account\.id === offering\.accountId\) return null/);
  assert.equal((offerings.match(/<BookingOptions offerings=/g) ?? []).length, 1);
  // A profile and the sheet over a post have the answer already, from the maker's booking part (M-202, M-220).
  assert.equal((offerings.match(/<KnownBookingOptions services=/g) ?? []).length, 2);
  assert.match(offerings, /<BookButton offering=\{offering\} linkKey=\{makerKey\} plain known=\{bookable\} \/>/);
});

test("booking asks the client to accept the non-refundable rule, supports the seller's own link and staging simulation", () => {
  const book = read("features/connected/Book.tsx");
  assert.match(book, /acceptRules: accepted/);
  assert.match(book, /linkKey/);
  assert.match(book, /"\/api\/bookings\/link\/"/);
  assert.match(book, /\/simulate"/);
  assert.match(book, /window\.location\.assign\(booking\.paymentUrl\)/);
});

test("bookings page reads in one round and admins find Bookings under Money", () => {
  const page = read("features/connected/Bookings.tsx");
  assert.match(page, /"\/api\/bookings\/me"/);
  assert.match(page, /"\/api\/bookings\/seller"/);
  assert.ok(!/useResource<[^>]+>\([^)]*mine\.data/.test(page));
  const sections = read("features/connected/admin-sections.ts");
  assert.match(sections, /href: "\/admin\/bookings\/", label: "Bookings"/);
  for (const route of ["app/book/page.tsx", "app/bookings/page.tsx", "app/admin/bookings/page.tsx"]) assert.ok(read(route).length > 0);
});

test("booking fee is a share of the price set on the service form; clients see the percentage and amount; sellers see what they owe Matlao", () => {
  const offerings = read("features/connected/OwnOfferings.tsx");
  assert.match(offerings, /<BookingPercentFields /);
  assert.match(offerings, /Add the price of this service/);
  assert.match(offerings, /"\/api\/bookings\/services\/"/);
  const book = read("features/connected/Book.tsx");
  assert.match(book, /bookingFeeText\(/);
  assert.match(book, /It comes off the price/);
  const page = read("features/connected/Bookings.tsx");
  assert.match(page, /function OwedCard/);
  assert.match(page, /"\/api\/bookings\/owed\/pay"/);
  assert.match(page, /salonPercent/);
  const admin = read("features/connected/AdminBookings.tsx");
  assert.match(admin, /\/owed`/);
  assert.ok(!/feeMustCoverMatlaoFee/.test(admin));
});

test("clients at once: the default is explained to everyone, the numbers come with the plans the server names (M-169)", async () => {
  const { clientsTogether, hoursLines, lengthText, planList } = await import("../src/features/connected/booking-words.ts");
  assert.equal(clientsTogether({ teamSize: "3", clientsAtOnce: "2", peoplePerClient: "1" }), 2);
  assert.equal(clientsTogether({ teamSize: "3", clientsAtOnce: "5", peoplePerClient: "2" }), 1);
  assert.equal(clientsTogether({ teamSize: "", clientsAtOnce: "5", peoplePerClient: "2" }), null);
  assert.equal(planList(["Pro", "Max", "Ultra"]), "Pro, Max and Ultra");
  assert.equal(lengthText(210), "3 hours 30 minutes");
  const day = { opens: "08:00", closes: "18:00", breakFrom: null, breakTo: null };
  assert.deepEqual(hoursLines([null, day, day, day, day, day, { ...day, closes: "14:00", breakFrom: "12:00", breakTo: "12:30" }]),
    ["Mon to Fri 08:00–18:00", "Sat 08:00–14:00, break 12:00–12:30", "Sun closed"]);
  const form = read("features/connected/OwnOfferings.tsx");
  assert.match(form, /<CapacityFields /);
  assert.match(read("features/connected/BookingSchedule.tsx"), /One client can book at a time\. Until that booking ends/);
});

test("clients see when the seller is open and whether the time is free before paying (M-169, M-170)", () => {
  const book = read("features/connected/Book.tsx");
  assert.match(book, /"\/api\/bookings\/availability\?offeringId="/);
  assert.match(book, /slot\.yours \? <Link/);
  assert.match(book, /Use the next free time/);
  assert.match(book, /slot\?\.open === false/);
});

test("the plans page names what a seller is sent there for (M-169, M-170)", () => {
  assert.match(read("features/connected/Membership.tsx"), /businesses: new Set\(\[[^\]]*"bookingHours", "bookingCapacity"/);
});

test("a seller reads what a refund will cost them before they decline or cancel (M-211)", async () => {
  const { sellerRefundWords } = await import("../src/features/connected/booking-words.ts");
  const money = (currency: string, minor: number) => `${currency} ${(minor / 100).toFixed(2)}`;
  const balance = { owedMinor: 0, creditMinor: 0, limitMinor: 20000, paused: false };
  const b = { currency: "GHS", owesIfRefundedMinor: 4500, matlaoFeeMinor: 500, matlaoDueMinor: 500, debtRecoveredMinor: 0 };
  const all = "The client gets the whole booking fee back.";
  const share = `${all} Your share, GHS 45.00, is added to what you owe Matlao and taken from your next bookings.`;
  assert.equal(sellerRefundWords({ ...b, owesIfRefundedMinor: 0 }, balance, money), all, "switched off by staff");
  assert.equal(sellerRefundWords({ ...b, owesIfRefundedMinor: 0, matlaoFeeMinor: 1700, debtRecoveredMinor: 1200 }, balance, money), `${all} The GHS 12.00 of your debt to Matlao that this payment paid off is owed again.`);
  assert.equal(sellerRefundWords(b, balance, money), share);
  assert.equal(sellerRefundWords(b, { ...balance, owedMinor: 1000 }, money), `${share} You will then owe GHS 55.00 in all.`);
  assert.equal(sellerRefundWords({ ...b, matlaoFeeMinor: 1700, debtRecoveredMinor: 1200 }, balance, money), `${share} You will then owe GHS 57.00 in all.`, "debt this payment had paid off is owed again");
  assert.equal(sellerRefundWords({ ...b, matlaoDueMinor: 900 }, { ...balance, owedMinor: 400 }, money), share, "the part of the fee it had not covered is no longer owed");
  assert.equal(sellerRefundWords(b, { ...balance, owedMinor: 16000 }, money), `${share} You will then owe GHS 205.00 in all, and new bookings pause until you pay it.`);
  assert.equal(sellerRefundWords(b, { ...balance, owedMinor: 21000, paused: true }, money), `${share} You will then owe GHS 255.00 in all.`);
  const page = read("features/connected/Bookings.tsx");
  assert.match(page, /sellerRefundWords\(b, owed, bookingMoney\)/);
  assert.match(read("features/connected/AdminBookings.tsx"), /draft\.sellerOwesRefunds === true/);
});

test("taking bookings starts with its state, and says On only when the server shows a service clients can book (staff testing, issue 27)", async () => {
  const { setupSteps, setupState } = await import("../src/features/connected/booking-words.ts");
  const service = (over = {}) => ({ bookingEnabled: true, price: { minor: 20000, currency: "GHS" }, ...over });
  const fresh = { enabled: true, payout: null, payoutSetup: { simulated: false }, schedule: { allowed: true, set: false }, owed: { paused: false }, services: [] as ReturnType<typeof service>[] };
  const ready = { ...fresh, payout: { simulated: false }, services: [service()] };
  const page = { services: { a: {} }, times: {}, hoursSet: false, paused: false, closed: false };
  assert.deepEqual(setupState(fresh, null, "checking"), { kind: "steps", left: 3 });
  assert.deepEqual(setupState({ ...fresh, schedule: { allowed: false, set: false } }, null, "known"), { kind: "steps", left: 2 }, "hours the plan does not have are not asked for");
  assert.deepEqual(setupState({ ...ready, services: [service({ price: null })] }, page, "known"), { kind: "steps", left: 2 });
  assert.deepEqual(setupState({ ...ready, payout: { simulated: true }, schedule: { allowed: true, set: true } }, page, "known"), { kind: "steps", left: 1 }, "a test account takes no real money");
  assert.deepEqual(setupSteps(ready), { payout: true, hours: false, fee: true });

  assert.deepEqual(setupState(ready, page, "known"), { kind: "on", services: 1, noTimes: false }, "without hours clients can ask for any time");
  assert.deepEqual(setupState(ready, { ...page, hoursSet: true }, "known"), { kind: "on", services: 1, noTimes: true });
  assert.deepEqual(setupState(ready, { ...page, hoursSet: true, times: { a: ["x"] } }, "known"), { kind: "on", services: 1, noTimes: false });
  // Never On while it is not known, or while something else keeps clients out.
  assert.equal(setupState(ready, page, "checking").kind, "checking");
  assert.equal(setupState(ready, page, "unknown").kind, "unknown");
  assert.equal(setupState(ready, null, "known").kind, "checking");
  assert.equal(setupState(ready, { services: { a: {} }, times: {}, hoursSet: false }, "known").kind, "unknown", "a visitor's answer says nothing about the seller's own state");
  assert.equal(setupState(ready, { ...page, closed: true }, "known").kind, "closed");
  assert.equal(setupState(ready, { ...page, paused: true }, "known").kind, "owed");
  assert.equal(setupState({ ...ready, owed: { paused: true } }, page, "known").kind, "owed");
  assert.equal(setupState({ ...ready, enabled: false }, page, "known").kind, "paused");
  assert.equal(setupState(ready, { ...page, services: {} }, "known").kind, "hidden", "the plan shows other services");

  const setup = read("features/connected/Bookings.tsx").split("function Setup(")[1].split("function PayoutForm(")[0];
  const at = (text: string) => { const found = setup.indexOf(text); assert.ok(found >= 0, text); return found; };
  const order = ["<SetupStart", "<OwedCard", 'id="bk-payout"', "<HoursCard", 'id="bk-fees"', 'id="bk-how"'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "state and checklist first, how it works last");
  for (const id of ["bk-payout", "bk-hours", "bk-fees", "bk-how"]) assert.ok((read("features/connected/Bookings.tsx") + read("features/connected/BookingSchedule.tsx")).includes(`id="${id}"`), id);
});
