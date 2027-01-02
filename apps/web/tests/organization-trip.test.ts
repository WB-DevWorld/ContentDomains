import assert from "node:assert/strict";
import test from "node:test";
import { backFromOrganization, endOrganizationTrip, leaveForOrganization, TRIP_MS } from "../src/features/connected/organization-trip.ts";

const kept = new Map<string, string>();
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) } });

test("somebody who went to AccessLobby for an organisation comes back to their organisations, once", () => {
  assert.equal(backFromOrganization("/", 1000), null);
  leaveForOrganization(1000);
  assert.equal(backFromOrganization("/", 2000), "/account/#organizations");
  assert.equal(backFromOrganization("/", 3000), null);
});

test("nobody is led away later, from a page they asked for, or after they came back another way", () => {
  leaveForOrganization(1000);
  assert.equal(backFromOrganization("/", 1000 + TRIP_MS), null);
  for (const asked of ["/account/", "/listings/", "/plans/", "/wallet/"]) {
    leaveForOrganization(1000);
    assert.equal(backFromOrganization(asked, 2000), null);
    assert.equal(backFromOrganization("/", 2000), null);
  }
  leaveForOrganization(1000);
  endOrganizationTrip();
  assert.equal(backFromOrganization("/", 2000), null);
});

test("a browser that keeps nothing changes nothing", () => {
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get() { throw new Error("blocked"); } });
  leaveForOrganization();
  assert.equal(backFromOrganization("/"), null);
});
