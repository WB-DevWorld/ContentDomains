import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("the account menu reaches Account and settings, and the page lists every member setting", () => {
  assert.match(read("features/connected/Shell.tsx"), /\{session && <Link href="\/account\/">.*Account and settings<\/Link>\}/);
  const account = read("features/connected/Account.tsx");
  for (const label of ["Data saver", "Profile", "Membership", "Privacy", "Notifications", "Your data", "Reports", "Blocked accounts", "Sign-in and security"]) assert.ok(account.includes("<strong>" + label) || account.includes(">" + label + "</strong>"), label);
  assert.match(account, /role="switch" className="ct-switch" aria-checked=\{dataSaver\}/);
  // The AccessLobby link shows only when the server returns a checked https address.
  assert.match(account, /\{security && <li>/);
  assert.match(account, /rel="noopener noreferrer"/);
});

test("Your data downloads the export and schedules deletion only after typing DELETE (M-063)", () => {
  const account = read("features/connected/Account.tsx");
  assert.match(account, /api<unknown>\("\/api\/me\/export"\)/);
  assert.match(account, /disabled=\{Boolean\(busy\) \|\| typed !== "DELETE" \|\| \(held !== null && !givingUp\)\}/);
  assert.match(account, /"\/api\/me\/deletion", \{ method: "POST", csrfToken: session\.csrfToken, body: \{ confirm: "DELETE", \.\.\.\(held \? \{ giveUpCredit: true \} : \{\}\) \} \}/);
  // Giving up wallet money (M-177) is offered only when the server allows it, and needs its own tick.
  assert.match(account, /mayGiveUp = held !== null && status\.data\?\.canGiveUpCredit === true/);
  assert.match(account, /"\/api\/me\/deletion", \{ method: "DELETE"/);
  assert.match(account, /href="\/activity\/#notification-settings"/);
});
