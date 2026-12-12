// Matlao app worker (M-053). Small on purpose: it makes Matlao installable,
// shows an offline page when there is no connection, and keeps already
// downloaded app files (scripts, styles, fonts, icons) so later visits use less
// mobile data. It never stores pages, API answers, photos or videos, so a
// member's private pages are never kept on the device and nothing is
// downloaded ahead of time. Because it serves no pages, a new version can take
// over at once without interrupting work in Studio.
const VERSION = "1";
const SHELL = "matlao-shell-v" + VERSION;
const FILES = "matlao-files-v1";
const OFFLINE_URL = "/offline.html";
const SHELL_URLS = [OFFLINE_URL, "/icons/icon-192.png"];
const FILE_LIMIT = 150;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(SHELL).then(cache => cache.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, FILES]);
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("matlao-") && !keep.has(name)).map(name => caches.delete(name)));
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
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok && response.type === "basic" && !response.headers.has("set-cookie")) {
    event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(cache)).catch(() => {}));
  }
  return response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    // Pages always come from the network. Only a failed connection shows the offline page.
    event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE_URL, { cacheName: SHELL })) ?? Response.error()));
    return;
  }
  if (isAppFile(url)) event.respondWith(appFile(event));
});
