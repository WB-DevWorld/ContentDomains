import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/features/connected/api.ts";
import type { MediaItem } from "../src/features/connected/contracts.ts";
import { advanceSessionRequestEpoch } from "../src/features/connected/session-recovery.ts";
import { resumeUpload, uploadFile, UPLOAD_TIMEOUT_MS, type UploadReservation } from "../src/features/connected/upload.ts";

const owner = { accountId: "account-a", userId: "person-a" };
const item: MediaItem = { id: "saved-asset", fileName: "photo.jpg", contentType: "image/jpeg", byteLength: 3, kind: "image", status: "pending", uploadRecovery: "pending" };
const accepted = { ...item, status: "uploaded" as const, uploadRecovery: undefined };
const file = () => new File([new Uint8Array([1, 2, 3])], "photo.jpg", { type: "image/jpeg" });
const reservation = () => ({ current: null } as { current: UploadReservation | null });
const permission = () => ({ action: "upload", id: item.id, fileName: item.fileName, contentType: item.contentType, byteLength: item.byteLength, kind: item.kind, uploadUrl: "https://storage.example/fixture", headers: { "Content-Type": "image/jpeg", "Content-Length": "3" }, expiresInSeconds: 600 });
type Call = { path: string; csrf?: string; body?: Record<string, unknown> };

function transport(t: TestContext, handler: (call: Call) => Promise<Response> | Response, transfers: (number | "timeout" | "network")[] = [200]) {
  const previousFetch = globalThis.fetch, previousXHR = globalThis.XMLHttpRequest;
  const calls: Call[] = [], requests: MockRequest[] = [];
  class MockRequest {
    status = 0; withCredentials = true; timeout = 0;
    upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
    onload: (() => void) | null = null; onerror: (() => void) | null = null;
    onabort: (() => void) | null = null; ontimeout: (() => void) | null = null;
    headers: Record<string, string> = {};
    open(method: string, url: string) { assert.equal(method, "PUT"); assert.ok(url.startsWith("https://storage.example/")); }
    setRequestHeader(name: string, value: string) { this.headers[name.toLowerCase()] = value; }
    abort() { this.onabort?.(); }
    send(body: File) {
      assert.equal(body.size, 3);
      requests.push(this);
      const outcome = transfers[requests.length - 1] ?? 200;
      queueMicrotask(() => {
        if (outcome === "timeout") this.ontimeout?.();
        else if (outcome === "network") this.onerror?.();
        else { this.status = outcome; this.upload.onprogress?.({ lengthComputable: true, loaded: 3, total: 3 }); this.onload?.(); }
      });
    }
  }
  globalThis.XMLHttpRequest = MockRequest as unknown as typeof XMLHttpRequest;
  globalThis.fetch = async (input, options) => {
    const call = { path: String(input), csrf: (options?.headers as Record<string, string> | undefined)?.["X-CSRF-Token"], body: options?.body ? JSON.parse(String(options.body)) : undefined };
    calls.push(call);
    return handler(call);
  };
  t.after(() => { globalThis.fetch = previousFetch; globalThis.XMLHttpRequest = previousXHR; });
  return { calls, requests };
}

test("a saved upload with bytes resumes without a local File, new reservation or PUT", async t => {
  const ref = reservation();
  const wire = transport(t, call => {
    assert.equal(call.path, "/api/media/saved-asset/resume");
    return Response.json({ action: "received", media: accepted });
  });
  const result = await resumeUpload(item, "fresh-csrf", new AbortController().signal, ref, owner);
  assert.equal(result.action, "received");
  assert.equal(wire.calls.length, 1); assert.equal(wire.requests.length, 0);
  assert.equal(ref.current, null);
});

test("missing bytes request the original file and retain the server asset through selection", async t => {
  const ref = reservation();
  const wire = transport(t, call => {
    if (call.path.endsWith("/resume")) return Response.json(permission());
    assert.equal(call.path, "/api/media/saved-asset/complete");
    return Response.json({ media: accepted });
  });
  assert.equal((await resumeUpload(item, "csrf", new AbortController().signal, ref, owner)).action, "upload");
  assert.equal(ref.current?.id, item.id); assert.equal(wire.requests.length, 0);
  const wrong = new File([new Uint8Array([1, 2, 3])], "another.jpg", { type: "image/jpeg" });
  await assert.rejects(uploadFile(wrong, "csrf", () => {}, new AbortController().signal, ref, owner), /original file/);
  assert.equal(wire.requests.length, 0); assert.equal(wire.calls.length, 1);
  const result = await uploadFile(file(), "csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(result.id, item.id);
  assert.equal(wire.requests.length, 1); assert.equal(wire.calls.length, 2);
  assert.equal(wire.requests[0].withCredentials, false);
  assert.deepEqual(wire.requests[0].headers, { "content-type": "image/jpeg" });
  assert.equal(ref.current, null);
});

test("PUT 403 keeps the reservation, checks custody, then sends with renewed permission", async t => {
  const ref = reservation();
  const wire = transport(t, call => {
    if (call.path.endsWith("/uploads")) return Response.json(permission());
    if (call.path.endsWith("/resume")) return Response.json(permission());
    return Response.json({ media: accepted });
  }, [403, 200]);
  const selected = file();
  await assert.rejects(uploadFile(selected, "old-csrf", () => {}, new AbortController().signal, ref, owner), error => error instanceof ApiError && error.status === 403);
  assert.equal(ref.current?.id, item.id); assert.equal(ref.current?.needsCheck, true);
  await uploadFile(selected, "new-csrf", () => {}, new AbortController().signal, ref, owner);
  assert.deepEqual(wire.calls.map(call => call.path), ["/api/media/uploads", "/api/media/saved-asset/resume", "/api/media/saved-asset/complete"]);
  assert.deepEqual(wire.calls.map(call => call.csrf), ["old-csrf", "new-csrf", "new-csrf"]);
  assert.equal(wire.requests.length, 2); assert.equal(ref.current, null);
});

test("a finite PUT timeout is uncertain, so arrived bytes recover without a second PUT", async t => {
  const ref = reservation();
  const wire = transport(t, call => call.path.endsWith("/uploads") ? Response.json(permission()) : Response.json({ action: "received", media: accepted }), ["timeout"]);
  const selected = file();
  await assert.rejects(uploadFile(selected, "csrf", () => {}, new AbortController().signal, ref, owner), error => error instanceof ApiError && error.code === "upload_transfer_timeout");
  assert.equal(ref.current?.id, item.id); assert.equal(wire.requests[0].timeout, UPLOAD_TIMEOUT_MS);
  assert.ok(UPLOAD_TIMEOUT_MS > 0 && UPLOAD_TIMEOUT_MS < 600000);
  await uploadFile(selected, "new-csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(wire.requests.length, 1);
  assert.deepEqual(wire.calls.map(call => call.path), ["/api/media/uploads", "/api/media/saved-asset/resume"]);
});

test("401 after transfer keeps the asset for confirmation with the new session CSRF", async t => {
  const ref = reservation();
  const wire = transport(t, call => {
    if (call.path.endsWith("/uploads")) return Response.json(permission());
    if (call.path.endsWith("/complete")) return Response.json({ message: "Sign in again." }, { status: 401 });
    assert.equal(call.csrf, "fresh-csrf");
    return Response.json({ action: "received", media: accepted });
  });
  const selected = file();
  await assert.rejects(uploadFile(selected, "old-csrf", () => {}, new AbortController().signal, ref, owner), error => error instanceof ApiError && error.status === 401);
  assert.equal(ref.current?.id, item.id); assert.equal(ref.current?.uploaded, true);
  await uploadFile(selected, "fresh-csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(wire.requests.length, 1);
  assert.deepEqual(wire.calls.map(call => call.path), ["/api/media/uploads", "/api/media/saved-asset/complete", "/api/media/saved-asset/resume"]);
});

test("an uncertain reservation response retries the stable request ID and discovers its original asset", async t => {
  const ref = reservation();
  let begins = 0;
  const wire = transport(t, call => {
    if (call.path.endsWith("/uploads")) {
      begins++;
      if (begins === 1) throw new TypeError("Response lost after reservation commit");
      return Response.json({ id: item.id, resumeRequired: true });
    }
    if (call.path.endsWith("/resume")) return Response.json(permission());
    return Response.json({ media: accepted });
  });
  const selected = file();
  await assert.rejects(uploadFile(selected, "csrf", () => {}, new AbortController().signal, ref, owner), ApiError);
  assert.equal(ref.current?.id, undefined); assert.ok(ref.current?.clientRequestId);
  const requestId = ref.current!.clientRequestId;
  await uploadFile(selected, "csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(wire.calls[0].body!.clientRequestId, requestId);
  assert.equal(wire.calls[1].body!.clientRequestId, requestId);
  assert.equal(wire.requests.length, 1);
  assert.deepEqual(wire.calls.map(call => call.path), ["/api/media/uploads", "/api/media/uploads", "/api/media/saved-asset/resume", "/api/media/saved-asset/complete"]);
});

test("another identity cannot resume retained files even when the account ID is shared", async t => {
  const ref = reservation();
  const wire = transport(t, () => Response.json(permission()));
  await resumeUpload(item, "csrf", new AbortController().signal, ref, owner);
  for (const other of [{ ...owner, userId: "person-b" }, { ...owner, accountId: "account-b" }]) {
    await assert.rejects(uploadFile(file(), "other-csrf", () => {}, new AbortController().signal, ref, other), error => error instanceof ApiError && error.code === "upload_owner_changed");
    await assert.rejects(resumeUpload(item, "other-csrf", new AbortController().signal, ref, other), error => error instanceof ApiError && error.code === "upload_owner_changed");
  }
  assert.equal(wire.calls.length, 1); assert.equal(wire.requests.length, 0);
  assert.equal(ref.current?.id, item.id);
});

test("session invalidation during begin preserves the returned ID but stops subsequent transfer", async t => {
  const ref = reservation();
  const wire = transport(t, call => {
    if (call.path.endsWith("/uploads")) { advanceSessionRequestEpoch(); return Response.json(permission()); }
    return Response.json({ action: "received", media: accepted });
  });
  const selected = file();
  await assert.rejects(uploadFile(selected, "old-csrf", () => {}, new AbortController().signal, ref, owner), error => error instanceof Error && error.name === "AbortError");
  assert.equal(ref.current?.id, item.id); assert.equal(wire.requests.length, 0);
  await uploadFile(selected, "new-csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(wire.calls[1].path, "/api/media/saved-asset/resume");
  assert.equal(wire.requests.length, 0);
});

test("late completion after invalidation cannot clear retained recovery state", async t => {
  const ref = reservation();
  const wire = transport(t, call => {
    if (call.path.endsWith("/uploads")) return Response.json(permission());
    if (call.path.endsWith("/complete")) { advanceSessionRequestEpoch(); return Response.json({ media: accepted }); }
    return Response.json({ action: "received", media: accepted });
  });
  const selected = file();
  await assert.rejects(uploadFile(selected, "old-csrf", () => {}, new AbortController().signal, ref, owner), error => error instanceof Error && error.name === "AbortError");
  assert.equal(ref.current?.id, item.id); assert.equal(ref.current?.needsCheck, true);
  const restored = await uploadFile(selected, "new-csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(restored.id, item.id); assert.equal(wire.requests.length, 1);
});

test("expired transfer permission checks storage again before any PUT", async t => {
  const ref = reservation();
  let checks = 0;
  const wire = transport(t, () => {
    checks++;
    return Response.json(checks === 1 ? permission() : { action: "received", media: accepted });
  });
  await resumeUpload(item, "csrf", new AbortController().signal, ref, owner);
  ref.current!.permissionExpiresAt = Date.now() - 1;
  const saved = await uploadFile(file(), "csrf", () => {}, new AbortController().signal, ref, owner);
  assert.equal(saved.id, item.id); assert.equal(checks, 2); assert.equal(wire.requests.length, 0);
});
