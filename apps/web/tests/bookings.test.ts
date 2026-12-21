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
  assert.match(shared, /"\/book\/\?offering="/);
  assert.match(shared, /session\?\.account\.id === offering\.accountId\) return null/);
  assert.equal((offerings.match(/<BookingOptions offerings=/g) ?? []).length, 2);
  assert.match(offerings, /<BookButton offering=\{offering\} \/>/);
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
  const offerings = read("features/connected/Offerings.tsx");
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
