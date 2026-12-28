import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { bookingMessage, looksLikeWhatsapp, whatsappLink } from "../src/features/connected/whatsapp.ts";
import { NO_DETAILS, deliveryBody, missingPart, withSavedWhatsapp, type DeliveryChoice } from "../src/features/connected/shop-delivery.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");

test("the booking message names the service, time and fee, and opens only at wa.me (M-178)", () => {
  const text = bookingMessage({ service: { name: "Knotless braids" }, mode: "home", sellerName: "Esi Boateng", paid: "GHS 90" }, "Sat, 27 Dec, 10:00", "https://matlao.com/bookings/?tab=seller");
  assert.equal(text, "Hi Esi, I booked Knotless braids with you on Matlao for Sat, 27 Dec, 10:00 your time (at my place). I paid the GHS 90 booking fee there. You can see it in your bookings: https://matlao.com/bookings/?tab=seller");
  const link = new URL(whatsappLink("https://wa.me/233241234567", text));
  assert.equal(link.origin + link.pathname, "https://wa.me/233241234567");
  assert.equal(link.searchParams.get("text"), text);
  assert.doesNotMatch(link.search, /\+/);
  assert.throws(() => whatsappLink("https://example.com/1", text));
});

test("checkout fills in the saved number, checks a typed one and sends it only when given", () => {
  const door = { code: "delivery-next-day", kind: "next-day", method: "delivery", title: "", description: "", price: 30 } as DeliveryChoice;
  const filled = withSavedWhatsapp({ ...NO_DETAILS, area: "Labone", address: "12 Palm Street" }, "233241234567");
  assert.deepEqual([filled.whatsapp, filled.phone], ["+233241234567", "+233241234567"]);
  assert.equal(withSavedWhatsapp({ ...NO_DETAILS, phone: "020 000 0000" }, "447700900123").phone, "020 000 0000", "what the last order used stays");
  assert.equal(withSavedWhatsapp({ ...NO_DETAILS, whatsapp: "+233200000000" }, "233241234567").whatsapp, "+233241234567", "the account's number is newer than an old order's");
  assert.equal(withSavedWhatsapp(NO_DETAILS, "447700900123").phone, "", "a courier needs a Ghana number");
  assert.equal(missingPart(door, filled, ["Labone"]), null);
  assert.equal(missingPart(door, { ...filled, whatsapp: "12" }, ["Labone"])?.field, "whatsapp");
  assert.equal(missingPart(door, { ...filled, whatsapp: "" }, ["Labone"]), null, "it is optional");
  assert.equal("whatsapp" in deliveryBody(door, { ...filled, whatsapp: " " }), false);
  assert.deepEqual([deliveryBody(door, { ...filled, keepWhatsapp: true })].map((b: any) => [b.whatsapp, b.saveWhatsapp]), [["+233241234567", true]]);
  for (const good of ["024 123 4567", "24 123 4567", "+233241234567", "+44 7700 900123"]) assert.equal(looksLikeWhatsapp(good), true, good);
  for (const bad of ["447700900123", "412345678", "024 123", "+2330241234567", "+233024123456", "+0241234567", "+2332412345", "+233 (0)24 123 4567"]) assert.equal(looksLikeWhatsapp(bad), false, bad);
});

test("WhatsApp is not on posts, profiles or the ask form", () => {
  for (const file of ["Post.tsx", "ProfilePortfolio.tsx", "AskForLook.tsx", "Feed.tsx"]) assert.doesNotMatch(read(file), /wa\.me|whatsappLink|WhatsappNumber/, file);
});
