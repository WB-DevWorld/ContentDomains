// Matlao app worker (M-053). Small on purpose: it makes Matlao installable,
// shows an offline page when there is no connection, and keeps already
// downloaded app files (scripts, styles, fonts, icons) so later visits use less
// mobile data. It never stores pages, API answers, photos or videos, so a
// member's private pages are never kept on the device and nothing is
// downloaded ahead of time. Because it serves no pages, a new version can take
// over at once without interrupting work in Studio.
// One exception: "Share to Matlao" from another app hands the shared photos or
// clips to Studio through a short-lived handoff (SHARE below). Studio removes
// them as soon as it reads them, and anything unread is removed after an hour.
const VERSION = "3";
const SHELL = "matlao-shell-v" + VERSION;
const FILES = "matlao-files-v1";
const OFFLINE_URL = "/offline.html";
const SHELL_URLS = [OFFLINE_URL, "/icons/icon-192.png?v=2"];
const FILE_LIMIT = 150;
const SHARE = "matlao-share-v1";
const SHARE_MAX_FILES = 10;
const SHARE_MAX_AGE_MS = 60 * 60 * 1000;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL).then(cache => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, FILES, SHARE]);
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("matlao-") && !keep.has(name)).map(name => caches.delete(name)));
    // Navigation preload stays off (13 December 2026). With it on, a visit to an
    // /api/ address (sign-in start and return) was sent twice: the worker leaves
    // those to the browser, which ignored the preloaded answer and asked again.
    // The first copy used up the one-time sign-in and the second showed "This
    // sign-in expired". disable() also turns it off where version 1 turned it on.
    if (self.registration.navigationPreload) await self.registration.navigationPreload.disable().catch(() => {});
    await self.clients.claim();
  })());
});

function isAppFile(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/icons/");
}

async function trim(cache) {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - FILE_LIMIT)).map(key => cache.delete(key)));
}

async function appFile(event) {
  const cache = await caches.open(FILES);
  // The offline page's own icon is kept with that page, not with the other files.
  const cached = await cache.match(event.request) ?? await (await caches.open(SHELL)).match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok && response.type === "basic" && !response.headers.has("set-cookie")) {
    event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(cache)).catch(() => {}));
  }
  return response;
}

// Share to Matlao (manifest share_target): keep the shared files for Studio, then open Studio.
async function receiveShare(request) {
  const cache = await caches.open(SHARE);
  const now = Date.now();
  for (const key of await cache.keys()) {
    const stored = await cache.match(key);
    if (!stored || now - Number(stored.headers.get("x-shared-at") || 0) > SHARE_MAX_AGE_MS) await cache.delete(key);
  }
  let count = 0;
  try {
    const form = await request.formData();
    const files = form.getAll("media").filter(item => typeof item === "object" && item && item.size > 0 && /^(image|video|audio)\//.test(item.type)).slice(0, SHARE_MAX_FILES);
    for (const [index, file] of files.entries()) {
      const headers = { "content-type": file.type, "x-shared-name": encodeURIComponent(file.name || "shared"), "x-shared-at": String(now) };
      await cache.put(new Request(`/__shared/${now}-${index}`), new Response(file, { headers }));
      count += 1;
    }
  } catch { count = 0; }
  return Response.redirect(new URL(count ? "/studio/?shared=" + now : "/studio/?shared=none", self.location.origin).href, 303);
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method === "POST" && new URL(request.url).pathname === "/share/" && new URL(request.url).origin === self.location.origin) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    // Pages always come from the network. Only a failed connection shows the offline page.
    event.respondWith((async () => {
      try { return await fetch(request); }
      catch { return (await caches.match(OFFLINE_URL, { cacheName: SHELL })) ?? Response.error(); }
    })());
    return;
  }
  if (isAppFile(url)) event.respondWith(appFile(event));
});

// Notifications on this device (M-061). The server encrypts each message for this
// browser; it carries a title, a short text, a Matlao link and the unread count.
self.addEventListener("push", event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { message = {}; }
  const title = typeof message.title === "string" && message.title ? message.title.slice(0, 120) : "Matlao";
  const body = typeof message.body === "string" ? message.body.slice(0, 240) : "";
  const url = typeof message.url === "string" && message.url.startsWith("/") && !message.url.startsWith("//") ? message.url : "/activity/";
  const tag = typeof message.tag === "string" ? message.tag.slice(0, 64) : "matlao";
  event.waitUntil((async () => {
    if (Number.isInteger(message.unread) && self.navigator.setAppBadge) await self.navigator.setAppBadge(message.unread).catch(() => {});
    await self.registration.showNotification(title, { body, tag, icon: "/icons/icon-192.png?v=2", data: { url } });
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/activity/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (open) { await open.focus(); if ("navigate" in open) await open.navigate(url.href).catch(() => {}); return; }
    await self.clients.openWindow(url.href);
  })());
});
