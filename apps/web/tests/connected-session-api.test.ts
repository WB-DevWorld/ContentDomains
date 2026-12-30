import test from "node:test";
import assert from "node:assert/strict";
import { api, ApiError } from "../src/features/connected/api.ts";
import { parseSession } from "../src/features/connected/contracts.ts";
import { advanceSessionRequestEpoch, sessionRequestEpoch } from "../src/features/connected/session-recovery.ts";

function installWindow() {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const events: CustomEvent[] = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: { dispatchEvent(event: CustomEvent) { events.push(event); return true; } } });
  return { events, restore() { if (previous) Object.defineProperty(globalThis, "window", previous); else Reflect.deleteProperty(globalThis, "window"); } };
}

test("an HTML 401 expires the initiating session before parsing without exposing its body", async () => {
  const original = globalThis.fetch;
  const browser = installWindow();
  const epoch = sessionRequestEpoch();
  try {
    globalThis.fetch = async () => new Response("<html>private ingress detail</html>", { status: 401 });
    await assert.rejects(api("/api/media"), (error: unknown) => error instanceof ApiError && error.status === 401 && !error.message.includes("ingress"));
    assert.equal(browser.events.length, 1);
    assert.equal(browser.events[0].type, "matlao:session-expired");
    assert.deepEqual(browser.events[0].detail, { epoch });
    await assert.rejects(api("/api/auth/me"), (error: unknown) => error instanceof ApiError && error.status === 401);
    assert.equal(browser.events.length, 1, "the session monitor owns its own /me outcome");
  } finally { globalThis.fetch = original; browser.restore(); }
});

test("a delayed unauthorized response keeps its old epoch after another login is accepted", async () => {
  const original = globalThis.fetch;
  const browser = installWindow();
  let respond!: (response: Response) => void;
  const epoch = sessionRequestEpoch();
  try {
    globalThis.fetch = async () => new Promise<Response>(resolve => { respond = resolve; });
    const request = api("/api/media");
    const failure = assert.rejects(request, (error: unknown) => error instanceof ApiError && error.status === 401);
    advanceSessionRequestEpoch();
    respond(Response.json({ message: "Expired" }, { status: 401 }));
    await failure;
    assert.equal(browser.events[0].detail.epoch, epoch);
    assert.notEqual(browser.events[0].detail.epoch, sessionRequestEpoch());
  } finally { globalThis.fetch = original; browser.restore(); }
});

test("the API deadline covers stalled response bodies and preserves timeout classification", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_input, options) => ({
      status: 200, ok: true, headers: new Headers(),
      json: () => new Promise((_resolve, reject) => options!.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })),
    }) as unknown as Response;
    await assert.rejects(api("/api/media", { timeoutMs: 15 }), (error: unknown) => error instanceof ApiError && error.status === 0 && error.code === "request_timeout");
  } finally { globalThis.fetch = original; }
});

test("caller cancellation is not mislabeled as a timeout or an expired sign-in", async () => {
  const original = globalThis.fetch;
  const browser = installWindow();
  const controller = new AbortController();
  try {
    globalThis.fetch = async (_input, options) => new Promise<Response>((_resolve, reject) => options!.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
    const request = api("/api/media", { signal: controller.signal });
    const failure = assert.rejects(request, (error: unknown) => error instanceof Error && error.name === "AbortError" && !(error instanceof ApiError));
    controller.abort();
    await failure;
    assert.equal(browser.events.length, 0);
  } finally { globalThis.fetch = original; browser.restore(); }
});

test("session deadlines are explicit UTC values, and legacy responses remain readable", () => {
  const session = {
    account: { id: "account", displayName: "Member", kind: "personal", plan: "Free" },
    user: { id: "identity", displayName: "Member" }, csrfToken: "csrf",
    capabilities: { publishing: true, media: true, enquiries: true, commerce: false, promotions: false, organizationManagement: false },
  };
  assert.equal(parseSession(session).expiresAt, undefined);
  assert.equal(parseSession({ ...session, expiresAt: "2026-12-10T01:31:40.000Z" }).expiresAt, "2026-12-10T01:31:40.000Z");
  for (const expiresAt of ["not a date", 42, null, "2026-12-10", "2026-12-10T01:31:40", "2026-99-99T01:31:40.000Z"]) assert.throws(() => parseSession({ ...session, expiresAt }));
  assert.throws(() => parseSession({ ...session, user: { ...session.user, id: "" } }));
});
