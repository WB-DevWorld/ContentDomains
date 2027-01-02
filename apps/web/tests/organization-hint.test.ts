import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestsOrganization } from "../src/features/connected/organization-hint.ts";

const who = (kind: string, organizations: boolean, managed = false) => ({ account: { kind, managed }, capabilities: { organizations } }) as never;

// M-241: nobody is led to organisations where they are off, or who already acts for one.
test("an organisation is suggested only to somebody acting as themselves, where organisations are on", () => {
  assert.equal(suggestsOrganization(who("personal", true)), true);
  assert.equal(suggestsOrganization(who("personal", false)), false);
  assert.equal(suggestsOrganization(who("organization", true)), false);
  assert.equal(suggestsOrganization(who("personal", true, true)), false);
  assert.equal(suggestsOrganization(null), false);
});
