// App install rules (decision M-053, owner answers 12 December 2026).
// The offer shows on every visit until Matlao is detected as installed. Its only
// close control is "Hide for 7 days", and it returns after 7 days, every time.
// Pure functions only, so the rules can be tested without a browser.

export const HIDE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
export const HIDE_MS = HIDE_DAYS * DAY;
// An installed app refreshes this mark on every launch. If the person removes the
// app, the mark lapses and the offer returns within this period.
export const INSTALLED_MARK_MS = 30 * DAY;

export type InstallSettings = { bar: boolean; moments: boolean; menu: boolean; phoneCode: boolean; hideDays: number };
export const DEFAULT_SETTINGS: InstallSettings = { bar: true, moments: true, menu: true, phoneCode: true, hideDays: HIDE_DAYS };

/** Accepts the server's settings only when they are well formed; otherwise the owner's defaults apply. */
export function readSettings(value: unknown): InstallSettings {
  const record = (value && typeof value === "object" ? (value as { settings?: unknown }).settings : null) as Record<string, unknown> | null;
  if (!record || typeof record !== "object") return DEFAULT_SETTINGS;
  const flag = (key: keyof InstallSettings) => (typeof record[key] === "boolean" ? record[key] as boolean : DEFAULT_SETTINGS[key] as boolean);
  const days = Number.isInteger(record.hideDays) && (record.hideDays as number) >= 1 && (record.hideDays as number) <= 30 ? record.hideDays as number : HIDE_DAYS;
  return { bar: flag("bar"), moments: flag("moments"), menu: flag("menu"), phoneCode: flag("phoneCode"), hideDays: days };
}

export const storageKeys = {
  hiddenUntil: "matlao:install-hidden-until",
  installedAt: "matlao:installed-at",
  moments: "matlao:install-moments",
  counted: "matlao:install-counted",
  lookedAround: "matlao:install-looked-around",
} as const;

export type InstallEvent = "shown" | "tapped" | "accepted" | "declined" | "hidden" | "installed" | "launched" | "guide" | "phone_code";
export type InstallPlace = "bar" | "moment" | "menu" | "guide" | "app";
/** Steps counted at most once a day per device and place, so the tally reads as people rather than page views. */
export const ONCE_A_DAY: InstallEvent[] = ["shown", "launched", "phone_code"];

export type InstallRoute =
  | "prompt"          // The browser can open its install dialog from our button.
  | "ios-safari"      // Share, Add to Home Screen.
  | "ios-browser"     // Chrome, Edge or Firefox on iPhone and iPad: same steps from their share button.
  | "in-app-android"  // Instagram, Facebook, TikTok and similar: open in Chrome first.
  | "in-app-ios"      // Same on iPhone and iPad: open in Safari first.
  | "samsung"         // Samsung Internet without an install event.
  | "firefox-android"
  | "firefox-windows"
  | "mac-safari"
  | "browser-menu";   // Chrome or Edge before the browser offers its own dialog.

export interface InstallEnvironment {
  userAgent: string;
  maxTouchPoints?: number;
  hasPrompt: boolean;
  hasWebInstall: boolean;
}

const inAppBrowser = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Snapchat|TikTok|musical_ly|Bytedance|LinkedInApp|Twitter for|Line\/|; wv\)/i;

export function isAppleTouch(env: InstallEnvironment) {
  return /iPhone|iPad|iPod/.test(env.userAgent) || (/Macintosh/.test(env.userAgent) && (env.maxTouchPoints ?? 0) > 1);
}

export function installRoute(env: InstallEnvironment): InstallRoute {
  const ua = env.userAgent;
  if (isAppleTouch(env)) {
    if (inAppBrowser.test(ua) || /GSA\//.test(ua)) return "in-app-ios";
    if (/CriOS|EdgiOS|FxiOS|OPiOS/.test(ua)) return "ios-browser";
    return "ios-safari";
  }
  const android = /Android/.test(ua);
  if (android && inAppBrowser.test(ua)) return "in-app-android";
  if (env.hasPrompt || (!android && env.hasWebInstall)) return "prompt";
  if (android) {
    if (/SamsungBrowser/.test(ua)) return "samsung";
    if (/Firefox/.test(ua)) return "firefox-android";
    return "browser-menu";
  }
  if (/Firefox/.test(ua)) return /Windows/.test(ua) ? "firefox-windows" : "browser-menu";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return "mac-safari";
  return "browser-menu";
}

export interface InstallState {
  now: number;
  standalone: boolean;
  installedAt: number | null;
  hiddenUntil: number | null;
  online: boolean;
  pathname: string;
  /** Whether this person has opened anything beyond the page they arrived on (M-173). */
  lookedAround?: boolean;
}

/** Matlao counts as installed while it runs as an app, or a launch of the app marked this browser recently. */
export function isInstalled(state: Pick<InstallState, "now" | "standalone" | "installedAt">) {
  if (state.standalone) return true;
  return state.installedAt !== null && state.installedAt <= state.now && state.now - state.installedAt < INSTALLED_MARK_MS;
}

// Shown while people look around, never over something they are doing (M-154): writing, choosing,
// paying, booking, answering or changing a setting. Never over staff tools or sign-in either, and
// nowhere in the Shop, whose own bars and cards stand at the bottom of the screen.
const quietPaths = /^\/(?:studio|promote|library|listings|offerings|activity|insights|account|settings|plans|wallet|book|bookings|questions|join|help\/contact|shop|admin|review-queue|moderation|curated-accounts|auth-complete|signin-problem)(?:\/|$)/;

export function showsOffer(state: InstallState) {
  // The first screen says what Matlao is; the offer waits until they have looked at something (M-173).
  if (state.lookedAround === false) return false;
  if (isInstalled(state) || !state.online || quietPaths.test(state.pathname)) return false;
  return state.hiddenUntil === null || state.hiddenUntil <= state.now;
}

/** "Hide for 7 days" always hides for exactly the set number of days from now (7 by the owner's rule; admins may change it, M-060). There is no permanent dismissal. */
export function hideUntil(now: number, days = HIDE_DAYS) {
  return now + days * DAY;
}

/** A computer rather than a phone or tablet: offered the code to open Matlao on a phone. */
export function isComputer(env: Pick<InstallEnvironment, "userAgent" | "maxTouchPoints">) {
  return !isAppleTouch({ ...env, hasPrompt: false, hasWebInstall: false }) && !/Android|Mobile/.test(env.userAgent);
}

export function hideLabel(days = HIDE_DAYS) {
  return days === 1 ? "Hide for 1 day" : `Hide for ${days} days`;
}

/** Reads a stored number defensively: anything unusable counts as absent. A hide date further ahead than the hide period is clamped to it. */
export function storedTime(value: string | null, now: number, kind: "hidden" | "installed", hideDays = HIDE_DAYS): number | null {
  if (value === null || !/^\d{1,16}$/.test(value)) return null;
  const time = Number(value);
  if (!Number.isSafeInteger(time)) return null;
  if (kind === "hidden") return Math.min(time, now + hideDays * DAY);
  return time;
}

export type InstallMoment = "post" | "save" | "follow";

export function offerText(route: InstallRoute, moment: InstallMoment | null, dataSaver: boolean) {
  const lead = moment === "post" ? "Your post is in. Install Matlao to see replies as they come in."
    : moment === "save" ? "Saved. Install Matlao to reach your saved looks in one tap."
    : moment === "follow" ? "Following. Install Matlao to keep up with them."
    : route === "in-app-android" ? "Open Matlao in Chrome to install it."
    : route === "in-app-ios" ? "Open Matlao in Safari to add it to your Home Screen."
    : route === "ios-safari" || route === "ios-browser" ? "Add Matlao to your Home Screen."
    : "Keep Matlao close.";
  return dataSaver ? lead + " It uses very little data." : lead;
}

export function actionLabel(route: InstallRoute) {
  // The same words everywhere: phones show the button without the sentence before it.
  return route === "in-app-android" ? "Open in Chrome" : "Install Matlao";
}

export function installSteps(route: InstallRoute): { title: string; steps: string[] } {
  switch (route) {
    case "ios-safari": return { title: "Add Matlao to your Home Screen", steps: [
      "Tap the Share button (a square with an arrow pointing up). On iPhone it is at the bottom or behind the ••• button; on iPad it is at the top.",
      "Scroll down and tap Add to Home Screen.",
      "Keep Open as Web App switched on, then tap Add.",
      "Open Matlao from its new icon. Sign in once more there if asked; the Home Screen app keeps its own sign-in.",
    ] };
    case "ios-browser": return { title: "Add Matlao to your Home Screen", steps: [
      "Tap the Share button in the address bar or the menu.",
      "Tap Add to Home Screen. If you do not see it, tap More or Edit Actions first.",
      "Tap Add, then open Matlao from its new icon. Sign in once more there if asked.",
    ] };
    case "in-app-ios": return { title: "Open Matlao in Safari first", steps: [
      "This app's built-in browser cannot add Matlao to your Home Screen.",
      "Tap ••• or the share icon at the top or bottom of the screen, then Open in Safari (or Open in browser).",
      "In Safari, tap Share, then Add to Home Screen.",
    ] };
    case "in-app-android": return { title: "Open Matlao in Chrome first", steps: [
      "This app's built-in browser cannot install Matlao.",
      "Tap Open in Chrome below. If nothing happens, tap ⋮ at the top right, then Open in browser or Open in Chrome.",
      "In Chrome, tap Install Matlao.",
    ] };
    case "samsung": return { title: "Install Matlao in Samsung Internet", steps: [
      "Tap the install icon in the address bar if you see one.",
      "Otherwise tap the menu (☰) at the bottom right, then Add page to, then Home screen.",
    ] };
    case "firefox-android": return { title: "Install Matlao in Firefox", steps: [
      "Tap ⋮ (the menu).",
      "Tap Add app to Home screen, or Install.",
    ] };
    case "firefox-windows": return { title: "Install Matlao in Firefox", steps: [
      "Click the web apps button in the address bar.",
      "Matlao is added to your taskbar and Start menu. You can pin it to the taskbar.",
    ] };
    case "mac-safari": return { title: "Add Matlao to your Dock", steps: [
      "In the menu bar, choose File, then Add to Dock.",
      "Click Add. Matlao then opens in its own window from the Dock.",
    ] };
    case "prompt":
    case "browser-menu": return { title: "Install Matlao", steps: [
      "On a computer: click the install icon at the right of the address bar, or open the browser menu and choose Install Matlao (in Chrome: Cast, save and share, then Install page as app; in Edge: Apps, then Install this site as an app).",
      "On Android: tap ⋮ at the top right, then Add to Home screen or Install app.",
    ] };
  }
}

/** Opens the current page in Chrome from an Android in-app browser; Chrome's fallback is the same page. */
export function chromeIntentUrl(href: string) {
  const url = new URL(href);
  if (url.protocol !== "https:") return href;
  return "intent://" + url.host + url.pathname + url.search + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(url.href) + ";end";
}
