import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { api, ApiError, RATE_LIMITED_TEXT } from "../src/features/connected/api.ts";
import { LIMIT_ACTIONS, parseLimitInput } from "../src/features/connected/limits-rules.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("a write limit shows one calm message and keeps the rate_limited code (M-065)", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: "rate_limited", message: "Server wording 10 per minute" }, { status: 429 });
    await assert.rejects(api("/api/posts/x/comments", { method: "POST", csrfToken: "t", body: {} }), (error: unknown) =>
      error instanceof ApiError && error.status === 429 && error.code === "rate_limited" && error.message === RATE_LIMITED_TEXT);
    assert.doesNotMatch(RATE_LIMITED_TEXT, /\d/);
    // Another 429 (sign-in) keeps its own server message.
    globalThis.fetch = async () => Response.json({ error: "request_rejected", message: "Too many sign-in attempts. Try again shortly." }, { status: 429 });
    await assert.rejects(api("/api/auth/login"), (error: unknown) => error instanceof ApiError && /sign-in attempts/.test(error.message));
  } finally { globalThis.fetch = original; }
});

test("Admin > Limits lists every limited action, reads empty as no limit and is in the admin bar", () => {
  assert.deepEqual(LIMIT_ACTIONS.map(([key]) => key), ["post", "comment", "report", "enquiry", "reply", "follow", "upload", "offering", "reaction", "place_request", "collection", "draft", "review", "push_device", "checkout"]);
  assert.equal(parseLimitInput(""), null);
  assert.equal(parseLimitInput(" 12 "), 12);
  assert.match(read("src/features/connected/admin-sections.ts"), /\/admin\/limits\//);
  assert.match(read("src/app/admin/limits/page.tsx"), /LimitsAdmin/);
  assert.match(read("src/features/connected/LimitsAdmin.tsx"), /\/api\/admin\/limits\/settings/);
});
