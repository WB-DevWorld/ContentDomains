import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { api, ApiError } from "../src/features/connected/api.ts";
import { answerWith, purposeOf } from "../src/features/connected/identity-gate.ts";
import { deletionCheckPath } from "../src/features/connected/mode.ts";

test("a check for a deletion is a sign-in of its own and returns only to a safe Matlao path (M-219)", () => {
  assert.equal(deletionCheckPath("/auth-complete/?attempt=1"), "/api/auth/login?reauth=deletion&returnTo=%2Fauth-complete%2F%3Fattempt%3D1");
  assert.equal(deletionCheckPath("https://evil.test/"), "/api/auth/login?reauth=deletion&returnTo=%2F");
});

test("the question knows what it is about", () => {
  assert.equal(purposeOf("/api/posts/1", "DELETE"), "item");
  assert.equal(purposeOf("/api/me/deletion", "POST"), "account");
  assert.equal(purposeOf("/api/auth/deletion-check", "PUT"), "setting");
  assert.equal(purposeOf("/api/auth/organizations/5f0c/profile", "POST"), "move");
});

test("a held-back deletion is sent again only when the person says so, with the new sign-in", async t => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const sent: string[] = [];
  globalThis.fetch = (async (_path: unknown, init: RequestInit) => {
    const token = new Headers(init.headers).get("X-CSRF-Token")!;
    sent.push(token);
    return token === "new" ? Response.json({ deleted: true }) : Response.json({ error: "deletion_check_required", message: "Confirm it’s you first. Nothing was changed." }, { status: 403 });
  }) as typeof fetch;
  const remove = () => api("/api/posts/1", { method: "DELETE", csrfToken: "old" });
  // Without a page that can ask, the refusal is shown.
  await assert.rejects(remove(), (error: unknown) => error instanceof ApiError && error.code === "deletion_check_required");
  const leave = answerWith(async () => { throw new ApiError("Nothing was deleted.", 0); });
  await assert.rejects(remove(), /Nothing was deleted/);
  assert.deepEqual(sent, ["old", "old"]);
  leave();
  const away = answerWith((_purpose, attempt) => attempt("new"));
  assert.deepEqual(await remove(), { deleted: true });
  assert.deepEqual(sent, ["old", "old", "old", "new"]);
  away();
});

test("the setting offers the five choices, says what never means and is found from the question", () => {
  const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");
  const setting = read("DeletionCheck.tsx");
  for (const name of ["Every time (recommended)", "Once a day", "Once a week", "Once a month", "Never"]) assert.ok(setting.includes(name), name);
  assert.match(setting, /can delete your things/);
  assert.match(setting, /id="deletion-check"/);
  assert.match(read("IdentityCheck.tsx"), /\/account\/#deletion-check/);
  assert.match(read("Shell.tsx"), /<IdentityCheck \/>/);
});
