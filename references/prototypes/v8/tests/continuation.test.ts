import assert from "node:assert/strict";
import test from "node:test";
import {
  composePath,
  lookPath,
  readComposeIntent,
} from "../src/features/account/continuation.ts";
import { destination } from "../src/features/account/actor.ts";

test("a feed reply returns to its exact public post and target through account selection", () => {
  const intent = {
    kind: "comment" as const,
    post: "soft-knotless-braids",
    parent: "sample:soft-knotless-braids:reply",
  };
  const url = new URL(
    composePath(lookPath(intent.post, "ama-mensah"), intent),
    "https://preview.test",
  );
  assert.equal(url.pathname, "/look/soft-knotless-braids/");
  assert.equal(url.hash, "#comments");
  assert.deepEqual(readComposeIntent(url.search), intent);
  assert.equal(
    destination(url.pathname + url.search + url.hash),
    url.pathname + url.search + url.hash,
  );
});

test("device, curated and profile contexts retain stable record identity and special characters", () => {
  const replyIntent = {
    kind: "comment" as const,
    post: "device:salon:id/1",
    parent: "local:question & answer",
  };
  const local = new URL(
    composePath(lookPath(replyIntent.post, "salon"), replyIntent),
    "https://preview.test",
  );
  assert.equal(local.searchParams.get("owner"), "salon");
  assert.equal(local.searchParams.get("id"), "id/1");
  assert.equal(local.hash, "#discussion");
  assert.deepEqual(readComposeIntent(local.search), replyIntent);
  const curated = new URL(
    lookPath("editorial:parting/01", "editorial-parting"),
    "https://preview.test",
  );
  assert.equal(curated.pathname, "/community/");
  assert.equal(curated.searchParams.get("work"), "parting/01");
  const enquiry = {
    kind: "enquiry" as const,
    provider: "esi-owusu",
    offer: "esi/knotless 01",
  };
  for (const base of [
    "/look/soft-knotless-braids/",
    "/listings/?profile=esi-owusu",
    "/post/?owner=salon&id=look1",
  ]) {
    const url = new URL(composePath(base, enquiry), "https://preview.test");
    assert.deepEqual(readComposeIntent(url.search), enquiry);
    if (url.pathname !== "/listings/") assert.equal(url.hash, "#services");
  }
  assert.equal(readComposeIntent("?compose=enquiry&provider=esi-owusu"), null);
  assert.equal(readComposeIntent("?compose=comment&replyTo=id"), null);
});
