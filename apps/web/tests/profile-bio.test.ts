import assert from "node:assert/strict";
import test from "node:test";
import {
  getActorPlan,
  setActorPlan,
  setSession,
} from "../src/features/account/actor.ts";
import { setBlocked } from "../src/features/account/follows.ts";
import {
  bioLimit,
  bioParts,
  publicBio,
  readBio,
  saveBio,
} from "../src/features/profile/bio.ts";

test("bio limits and allowed public links are determined by the owner's current plan", () => {
  assert.deepEqual(
    ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"].map((p) =>
      bioLimit(p as Parameters<typeof bioLimit>[0]),
    ),
    [0, 0, 3000, 3000, 5000, 5000],
  );
  const long = "💇".repeat(5000);
  assert.equal(publicBio(long, "Plus"), "💇".repeat(3000));
  assert.equal(publicBio(long, "Free"), "");
  const text =
    "More (https://example.com/cuts). javascript:alert(1) https://person:pw@example.com";
  assert.deepEqual(bioParts(text, "Pro"), [{ text }]);
  const linked = bioParts(text, "Ultra");
  assert.deepEqual(
    linked.filter((part) => part.href),
    [{ text: "https://example.com/cuts", href: "https://example.com/cuts" }],
  );
  assert.equal(linked.map((part) => part.text).join(""), text);
});

test("account changes, blocks and downgrades project the correct bio and preserve the owner's saved text", () => {
  function storage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
  }
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      localStorage: storage(),
      sessionStorage: storage(),
    }),
  });
  try {
    setSession("salon");
    assert.equal(getActorPlan(), "Pro");
    assert.throws(() => saveBio("salon", "x".repeat(3001)), /3,000/);
    setActorPlan("Max");
    const full = "💇".repeat(5000);
    saveBio("salon", full);
    assert.throws(() => saveBio("salon", full + "x"), /5,000/);
    setSession("personal");
    assert.equal(readBio("personal"), "");
    assert.equal(readBio("salon"), full);
    assert.throws(() => saveBio("salon", "wrong account"), /Switch/);
    assert.throws(() => saveBio("personal", "free"), /Plus/);
    setBlocked("salon", true);
    assert.equal(readBio("salon"), "");
    setBlocked("salon", false);
    setSession("salon");
    setActorPlan("Plus");
    assert.equal(readBio("salon"), full);
    setSession("guest");
    assert.equal(readBio("salon"), "💇".repeat(3000));
    setSession("salon");
    setActorPlan("Basic");
    setSession("guest");
    assert.equal(readBio("salon"), "");
    setSession("salon");
    setActorPlan("Ultra");
    setSession("guest");
    assert.equal(readBio("salon"), full);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
