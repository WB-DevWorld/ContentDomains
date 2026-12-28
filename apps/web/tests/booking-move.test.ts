import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { instantText, localClock, localDay, moveText } from "../src/features/connected/booking-words.ts";

// M-200: moving a booking to another time.
test("a date and a time field become one moment, and nothing while either is missing or wrong", () => {
  const at = new Date(instantText("2027-01-15", "10:30"));
  assert.deepEqual([localDay(at), localClock(at)], ["2027-01-15", "10:30"]);
  for (const [date, time] of [["", "10:30"], ["2027-01-15", ""], ["2027-13-40", "10:30"]]) assert.equal(instantText(date, time), "");
});

test("a suggestion says who asked, until when, and that the booked time stays", () => {
  const move = { id: "m", startsAt: "NEW", expiresAt: "END", confirmBy: null };
  const same = (iso: string) => iso;
  const mine = moveText({ ...move, mine: true }, "Ama", "OLD", same, "client");
  assert.equal(mine.title, "You suggested NEW");
  assert.match(mine.body, /Ama can accept until END.*stays on OLD.*isn’t held/);
  const theirs = moveText({ ...move, mine: false }, "Ama", "OLD", same, "client");
  assert.equal(theirs.title, "Ama suggests NEW");
  assert.match(theirs.body, /stays on OLD unless you accept by END.*fee stays the same/);
});

test("while the seller has not confirmed, nobody is told that the booked time is settled", () => {
  const move = { id: "m", startsAt: "NEW", expiresAt: "END", confirmBy: "LATEST" };
  const text = (mine: boolean, role: "client" | "seller") => moveText({ ...move, mine }, "Ama", "OLD", iso => iso, role).body;
  assert.match(text(false, "client"), /If you keep OLD, the seller still has to confirm it by LATEST, or you get the whole fee back/);
  assert.match(text(true, "client"), /The seller still has to confirm/);
  assert.match(text(true, "seller"), /You still have to confirm.*LATEST.*the client gets/);
  assert.match(text(false, "seller"), /Accept by END, or confirm the booked time, OLD, by LATEST\. Otherwise the booking is declined/);
});

test("a client is told which fee is lost before a paid booking is cancelled", () => {
  const page = readFileSync(new URL("../src/features/connected/Bookings.tsx", import.meta.url), "utf8");
  assert.match(page, /action === "cancel" && losesFee && asking !== action\) \{ setAsking\(action\)/);
  assert.match(page, /you don’t get the \{bookingMoney\(b\.currency, b\.feeMinor\)\} booking fee back/);
});
