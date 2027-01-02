import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { freeCodes, inviteMessage, personalInvite, unusedCodeText } from "../src/features/connected/referral.ts";
import { whatsappDigits, whatsappLink } from "../src/features/connected/whatsapp.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");
const link = "https://matlao.com/join/?code=AAK96HGGCE";

test("M-216: the invite greets the person by name and keeps the usual words and the link last", () => {
  assert.equal(personalInvite("", link, true), inviteMessage(link, true));
  assert.equal(personalInvite("  Sample   Person ", link, true), "Hi Sample Person, join me on Matlao, where we share hair inspiration and the story behind every look. This invite lets one person join: " + link);
  assert.ok(personalInvite("Ama", link, false).endsWith("Here is my invite link: " + link));
});

test("M-216: a typed number becomes WhatsApp's own address, the way the server reads it", () => {
  for (const typed of ["024 123 4567", "24 123 4567", "+233 24 123 4567", "00233241234567", "233-24-123-4567"]) assert.equal(whatsappDigits(typed), "233241234567", typed);
  assert.equal(whatsappDigits("+44 7700 900123"), "447700900123");
  for (const wrong of ["", "12345", "024 123", "447700900123", "+0241234567", "call me"]) assert.equal(whatsappDigits(wrong), null, wrong);
  const url = new URL(whatsappLink("https://wa.me/" + whatsappDigits("024 123 4567"), "Hi & bye\n" + link));
  assert.deepEqual([url.origin + url.pathname, url.searchParams.get("text")], ["https://wa.me/233241234567", "Hi & bye\n" + link]);
});

test("M-216: an invite already sent to somebody is not offered to the next person", () => {
  const codes = [{ code: "A", status: "available", sentTo: "Sample" }, { code: "B", status: "used" }, { code: "C", status: "available", sentTo: null }, { code: "D", status: "available" }, { code: "E", status: "available", sent: true, sentTo: null }];
  assert.deepEqual(freeCodes(codes).map(item => item.code), ["C", "D"]);
  assert.deepEqual(codes.filter(item => item.status === "available").map(unusedCodeText), ["Sent to Sample, not used yet", "Not used yet", "Not used yet", "Already sent, not used yet"]);
});

test("M-216: WhatsApp opens in the press itself, saving outlives the page, and numbers stay out of addresses", () => {
  const form = read("InviteWhatsApp.tsx");
  const send = form.slice(form.indexOf("function send("), form.indexOf("if (sent) return"));
  assert.doesNotMatch(send, /await/, "a window opened later is blocked");
  assert.match(form, /keepalive: true/);
  assert.doesNotMatch(form, /CONTACTS_PATH \+ [^;]*number/);
  assert.match(form, /Matlao can’t send it for you/);
  assert.match(read("AdminInvites.tsx"), /<WhatsAppInviteForm/);
  assert.match(read("InviteFriends.tsx"), /<InviteContacts/);
});

test("M-236: a number is read as in the member's own country, and the two copies of the rule are the same", () => {
  for (const [country, typed, digits] of [["NG", "0803 123 4567", "2348031234567"], ["KE", "0712 345 678", "254712345678"], ["ZA", "082 123 4567", "27821234567"], [null, "024 123 4567", "233241234567"]] as const) assert.equal(whatsappDigits(typed, country), digits, typed);
  assert.equal(whatsappDigits("07700 900123", "GB"), null, "elsewhere the calling code is typed");
  assert.equal(whatsappDigits("+27 82 123 4567", "KE"), "27821234567");
  assert.equal(read("phone-numbers.ts"), readFileSync(new URL("../../api/src/content/phone-numbers.ts", import.meta.url), "utf8"));
});
