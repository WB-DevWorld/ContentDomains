import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SETTINGS, actionLabel, hideLabel, isComputer, readSettings, HIDE_MS, INSTALLED_MARK_MS, chromeIntentUrl, hideUntil, installRoute, installSteps, isInstalled, offerText, showsOffer, storedTime, type InstallRoute } from "../src/features/connected/install-rules.ts";
import { INSTALL_ENTRY } from "../src/features/connected/menu-groups.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const day = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 12, 22, 0, 0);

const agents = {
  androidChrome: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 14; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
  androidInstagram: "Mozilla/5.0 (Linux; Android 14; TECNO KJ5; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 360.0.0.0 Android",
  androidFacebook: "Mozilla/5.0 (Linux; Android 13; Infinix X6833B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.0;]",
  iphoneSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.0.0 Mobile/15E148 Safari/604.1",
  iphoneTikTok: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_42.0.0 BytedanceWebview/d8a21c6",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
  windowsChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
  windowsFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0",
};

function route(userAgent: string, extra: { hasPrompt?: boolean; hasWebInstall?: boolean; maxTouchPoints?: number } = {}): InstallRoute {
  return installRoute({ userAgent, hasPrompt: false, hasWebInstall: false, maxTouchPoints: 0, ...extra });
}

test("each browser gets the install method it supports", () => {
  assert.equal(route(agents.androidChrome, { hasPrompt: true }), "prompt");
  assert.equal(route(agents.androidChrome), "browser-menu");
  // Web Install API is only relied on for computers; Android waits for the browser's install event.
  assert.equal(route(agents.androidChrome, { hasWebInstall: true }), "browser-menu");
  assert.equal(route(agents.windowsChrome, { hasWebInstall: true }), "prompt");
  assert.equal(route(agents.samsung), "samsung");
  assert.equal(route(agents.samsung, { hasPrompt: true }), "prompt");
  assert.equal(route(agents.androidFirefox), "firefox-android");
  assert.equal(route(agents.androidInstagram, { hasPrompt: true }), "in-app-android");
  assert.equal(route(agents.androidFacebook), "in-app-android");
  assert.equal(route(agents.iphoneSafari), "ios-safari");
  assert.equal(route(agents.iphoneChrome), "ios-browser");
  assert.equal(route(agents.iphoneTikTok), "in-app-ios");
  assert.equal(route(agents.ipad, { maxTouchPoints: 5 }), "ios-safari");
  assert.equal(route(agents.macSafari), "mac-safari");
  assert.equal(route(agents.windowsFirefox), "firefox-windows");
  assert.equal(route(agents.windowsChrome), "browser-menu");
});

test("Hide for 7 days hides for exactly 7 days and the offer returns every time until install", () => {
  const base = { standalone: false, installedAt: null, online: true, pathname: "/" };
  assert.equal(showsOffer({ ...base, now, hiddenUntil: null }), true);
  let hidden = hideUntil(now);
  assert.equal(hidden - now, 7 * day);
  assert.equal(HIDE_MS, 7 * day);
  assert.equal(showsOffer({ ...base, now: now + 6 * day, hiddenUntil: hidden }), false);
  assert.equal(showsOffer({ ...base, now: now + 7 * day, hiddenUntil: hidden }), true);
  // There is no limit on how many times it returns.
  for (let cycle = 1; cycle <= 10; cycle++) {
    const at = now + cycle * 7 * day;
    hidden = hideUntil(at);
    assert.equal(showsOffer({ ...base, now: at + day, hiddenUntil: hidden }), false);
    assert.equal(showsOffer({ ...base, now: hidden, hiddenUntil: hidden }), true);
  }
});

test("installed apps, offline browsers and work in progress never see the offer", () => {
  const base = { now, hiddenUntil: null, online: true, pathname: "/", installedAt: null, standalone: false };
  assert.equal(showsOffer({ ...base, standalone: true }), false);
  assert.equal(showsOffer({ ...base, installedAt: now - day }), false);
  assert.equal(showsOffer({ ...base, online: false }), false);
  for (const pathname of ["/studio/", "/promote/", "/admin/featured/", "/review-queue/", "/auth-complete/", "/account/", "/activity/", "/library/", "/listings/", "/plans/", "/wallet/", "/bookings/", "/insights/", "/join/", "/shop/", "/shop/product/", "/shop/saved/", "/shop/compare/", "/shop/bag/", "/shop/pay/", "/help/contact/"]) assert.equal(showsOffer({ ...base, pathname }), false, pathname);
  for (const pathname of ["/", "/explore/", "/post/", "/saved/", "/me/", "/people/", "/rankings/", "/collections/", "/help/"]) assert.equal(showsOffer({ ...base, pathname }), true, pathname);
  // A removed app stops counting once its launch mark lapses.
  assert.equal(isInstalled({ now, standalone: false, installedAt: now - INSTALLED_MARK_MS }), false);
  assert.equal(isInstalled({ now, standalone: false, installedAt: now + day }), false);
});

test("stored values are read defensively and a hide cannot be stretched past 7 days", () => {
  assert.equal(storedTime(null, now, "hidden"), null);
  assert.equal(storedTime("soon", now, "hidden"), null);
  assert.equal(storedTime("-5", now, "hidden"), null);
  assert.equal(storedTime(String(now + 400 * day), now, "hidden"), now + HIDE_MS);
  assert.equal(storedTime(String(now - day), now, "installed"), now - day);
});

test("wording says what happens, and every route has steps", () => {
  assert.equal(offerText("prompt", null, false), "Keep Matlao close.");
  assert.match(offerText("ios-safari", null, true), /Home Screen\. It uses very little data\.$/);
  assert.match(offerText("prompt", "post", false), /^Your post is in\./);
  for (const name of ["prompt", "ios-safari", "ios-browser", "in-app-android", "in-app-ios", "samsung", "firefox-android", "firefox-windows", "mac-safari", "browser-menu"] as InstallRoute[]) {
    const guide = installSteps(name);
    assert.ok(guide.title && guide.steps.length >= 2, name);
  }
  assert.equal(chromeIntentUrl("https://staging.matlao.com/post/?id=7"), "intent://staging.matlao.com/post/?id=7#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fstaging.matlao.com%2Fpost%2F%3Fid%3D7;end");
  assert.equal(chromeIntentUrl("http://localhost:3000/"), "http://localhost:3000/");
});

test("the offer has no permanent dismissal and the menu entry stays until install", () => {
  const offer = read("src/features/connected/InstallOffer.tsx");
  assert.match(offer, /hideLabel\(switches\.hideDays\)/);
  assert.match(read("src/features/connected/install-rules.ts"), /`Hide for \$\{days\} days`/);
  assert.doesNotMatch(offer, /Don.t show again|Never|aria-label="Dismiss/);
  const shell = read("src/features/connected/Shell.tsx");
  assert.match(shell, /<InstallOffer \/>/);
  assert.match(shell, /<InstallMenuItem \/>/);
  assert.match(read("src/features/connected/Studio.tsx"), /matlao:posted/);
});

test("the bar is one line and the page keeps its measured height free under itself (staff testing, issue 17)", () => {
  // The action says what it does without the sentence, which phones leave out to stay on one line.
  assert.equal(actionLabel("prompt"), "Install Matlao");
  assert.equal(actionLabel("ios-safari"), "Install Matlao");
  assert.equal(actionLabel("in-app-android"), "Open in Chrome");
  const offer = read("src/features/connected/InstallOffer.tsx");
  const css = read("src/features/connected/install.css");
  assert.match(offer, /new ResizeObserver\(measure\)/, "measured again when text size, wrapping or the bottom menu changes");
  assert.match(offer, /"--install-bar"/);
  assert.match(offer, /"--bottom-nav"/);
  assert.match(css, /\.mn-main \{ padding-bottom: calc\(var\(--install-bar, 0px\)/);
  assert.match(css, /scroll-padding-block-end: calc\([^;]*var\(--install-bar, 0px\)/, "a field reached with Tab is not under the bar");
  assert.doesNotMatch(css, /padding-bottom: (?:88|104)px/, "no guessed height");
  assert.match(css, /:focus\) \.mn-install \{ visibility: hidden/, "never over a form somebody is filling in");
});

test("the phone's More sheet offers Install Matlao by the same rule as the account menu", () => {
  const shell = read("src/features/connected/Shell.tsx");
  const sheet = shell.slice(shell.indexOf('id="ct-bottom-sheet"'), shell.indexOf("function GuestLinks"));
  assert.match(sheet, /<InstallMenuItem hint=\{false\}/);
  assert.match(read("src/features/connected/InstallOffer.tsx"), /if \(install\.installed \|\| !install\.settings\.menu\) return null;/);
  assert.equal(INSTALL_ENTRY.label, "Install Matlao");
});

test("every place names the same version of the app icons, so devices fetch a changed one", () => {
  const places = ["public/manifest.webmanifest", "public/offline.html", "public/app-sw.js", "src/app/layout.tsx", "src/features/connected/link-preview.ts"];
  const named = places.flatMap(place => read(place).match(/\/icons\/[a-z0-9-]+\.png[^"]*/g) ?? []);
  assert.ok(named.length >= places.length);
  assert.equal(new Set(named.map(address => address.split("?")[1])).size, 1, named.join(" "));
  assert.match(named[0], /\?v=\d+$/);
});

test("the app worker never stores pages, API answers or media, and does not use the retired /sw.js", () => {
  const worker = read("public/app-sw.js");
  assert.match(worker, /url\.pathname\.startsWith\("\/api\/"\)\) return;/);
  assert.match(worker, /request\.mode === "navigate"/);
  assert.doesNotMatch(worker, /cache\.put\(request/, "navigations are never written to the cache");
  assert.match(worker, /\/_next\/static\//);
  assert.doesNotMatch(worker, /backblazeb2|\/media\//);
  assert.match(read("src/features/connected/InstallOffer.tsx"), /register\("\/app-sw\.js"/);
  assert.match(read("next.config.ts"), /source: "\/app-sw\.js"/);
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(manifest.id, "/");
  assert.equal(manifest.display, "standalone");
  assert.deepEqual(manifest.shortcuts.map((item: { url: string }) => item.url), ["/studio/", "/saved/", "/activity/"]);
  assert.match(read("public/offline.html"), /You're offline/);
});

test("admin settings: the owner's defaults apply unless the server sends well-formed values", () => {
  assert.deepEqual(DEFAULT_SETTINGS, { bar: true, moments: true, menu: true, phoneCode: true, hideDays: 7 });
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings({ settings: { bar: false, hideDays: 99, menu: "no" } }), { ...DEFAULT_SETTINGS, bar: false });
  assert.equal(readSettings({ settings: { hideDays: 14 } }).hideDays, 14);
  assert.equal(hideLabel(), "Hide for 7 days");
  assert.equal(hideLabel(1), "Hide for 1 day");
  assert.equal(hideUntil(now, 14) - now, 14 * day);
  assert.equal(storedTime(String(now + 20 * day), now, "hidden", 14), now + 14 * day);
});

test("only computers are offered the phone code", () => {
  assert.equal(isComputer({ userAgent: agents.windowsChrome }), true);
  assert.equal(isComputer({ userAgent: agents.macSafari, maxTouchPoints: 0 }), true);
  assert.equal(isComputer({ userAgent: agents.ipad, maxTouchPoints: 5 }), false);
  assert.equal(isComputer({ userAgent: agents.androidChrome }), false);
  assert.equal(isComputer({ userAgent: agents.iphoneSafari }), false);
});
