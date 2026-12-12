import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { transact } from "../src/features/membership/store.ts";
import { dueAt, day } from "../src/features/membership/model.ts";
import {
  getActorPlan,
  setActorPlan,
  setSession,
} from "../src/features/account/actor.ts";

test("durable membership is actor-specific and expiry applies on an independent read", async () => {
  class DemoStorage {
    entries = new Map<string, string>();
    setItem(key: string, value: string) {
      this.entries.set(key, value);
    }
    getItem(key: string) {
      return this.entries.get(key) ?? null;
    }
  }
  const localStorage = new DemoStorage();
  const windowStub = Object.assign(new EventTarget(), {
    sessionStorage: new DemoStorage(),
    localStorage,
  });
  Object.defineProperty(globalThis, "window", {
    value: windowStub,
    configurable: true,
  });
  try {
    setSession("personal");
    const membership = {
      plan: "Max",
      interval: "Monthly",
      anchor: Date.now(),
      paidPeriods: 1,
      scheduledFree: false,
    } as const;
    await transact((s) => ({
      ...s,
      accounts: { ...s.accounts, personal: { membership } },
    }));
    const restored = (await transact()).accounts.personal.membership!;
    assert.deepEqual(restored, membership);
    localStorage.setItem(
      "matlao:membership-term:personal",
      JSON.stringify({ plan: "Max", end: dueAt(restored) + 7 * day }),
    );
    setActorPlan("Max");
    assert.equal(getActorPlan(), "Max");
    setSession("salon");
    assert.equal(getActorPlan(), "Pro");
    assert.equal((await transact()).accounts.personal.membership?.plan, "Max");
    assert.equal((await transact()).accounts.salon, undefined);
    setSession("personal");
    localStorage.setItem(
      "matlao:membership-term:personal",
      JSON.stringify({ plan: "Max", end: Date.now() - 1 }),
    );
    assert.equal(getActorPlan(), "Free");
    assert.equal(getActorPlan("salon"), "Pro");
    await assert.rejects(
      transact(() => {
        throw new Error("Conflicting change.");
      }),
      /Conflicting change/,
    );
    assert.deepEqual((await transact()).accounts.personal.membership, restored);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
