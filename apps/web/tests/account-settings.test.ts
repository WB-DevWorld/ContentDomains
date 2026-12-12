import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("the account menu reaches Account and settings, and the page lists every member setting", () => {
  assert.match(read("features/connected/Shell.tsx"), /\{session && <Link href="\/account\/">.*Account and settings<\/Link>\}/);
  const account = read("features/connected/Account.tsx");
  for (const label of ["Data saver", "Profile", "Membership", "Privacy", "Reports", "Blocked accounts", "Sign-in and security"]) assert.ok(account.includes("<strong>" + label) || account.includes(">" + label + "</strong>"), label);
  assert.match(account, /role="switch" className="ct-switch" aria-checked=\{dataSaver\}/);
  // The AccessLobby link shows only when the server returns a checked https address.
  assert.match(account, /\{security && <li>/);
  assert.match(account, /rel="noopener noreferrer"/);
});
