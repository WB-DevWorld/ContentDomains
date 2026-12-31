"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Icon from "@/components/Icon";
import { useDataSaver } from "./data-saver";
import { actionLabel, chromeIntentUrl, DEFAULT_SETTINGS, hideLabel, hideUntil, installRoute, installSteps, isComputer, isInstalled, offerText, ONCE_A_DAY, readSettings, showsOffer, storageKeys, storedTime, type InstallEvent, type InstallMoment, type InstallPlace, type InstallRoute, type InstallSettings } from "./install-rules";
import { INSTALL_ENTRY } from "./menu-groups";
import { qrMatrix, qrPath } from "./qr";
import "./install.css";

// App install offer and worker (M-053, M-060). Rules live in install-rules.ts.

type PromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallNavigator = Navigator & { standalone?: boolean; install?: () => Promise<unknown> };

const changed = "matlao:install-state";
let deferredPrompt: PromptEvent | null = null;
let listening = false;
let settings: InstallSettings = DEFAULT_SETTINGS;
let settingsRequested = false;

function read(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }
function notify() { window.dispatchEvent(new Event(changed)); }

function standalone() {
  return ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"].some(mode => window.matchMedia?.(`(display-mode: ${mode})`).matches)
    || (navigator as InstallNavigator).standalone === true;
}

function currentRoute(): InstallRoute {
  return installRoute({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, hasPrompt: deferredPrompt !== null, hasWebInstall: typeof (navigator as InstallNavigator).install === "function" });
}

/** Anonymous daily tally (M-060): only the step, the browser route and the place are sent. */
function count(event: InstallEvent, place: InstallPlace) {
  try {
    if (ONCE_A_DAY.includes(event)) {
      const key = `${storageKeys.counted}:${new Date().toISOString().slice(0, 10)}:${event}:${place}`;
      if (read(key)) return;
      write(key, "1");
    }
    // same-origin, not omit: staging sits behind Cloudflare Access, which needs its own cookie.
    // The api never reads the session on these two public, anonymous routes.
    void fetch("/api/install/events", { method: "POST", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, route: currentRoute(), place }) }).catch(() => {});
  } catch { /* counting never gets in the way */ }
}

function markInstalled() { write(storageKeys.installedAt, String(Date.now())); notify(); }

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); deferredPrompt = event as PromptEvent; notify(); });
  window.addEventListener("appinstalled", () => { deferredPrompt = null; count("installed", "app"); markInstalled(); });
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  window.addEventListener("storage", event => { if (event.key?.startsWith("matlao:install")) notify(); });
  // A launch of the installed app tells this browser that Matlao is installed here.
  if (standalone()) { markInstalled(); count("launched", "app"); }
}
if (typeof window !== "undefined") listen();

function loadSettings() {
  if (settingsRequested) return;
  settingsRequested = true;
  void fetch("/api/install/settings", { credentials: "same-origin" }).then(response => (response.ok ? response.json() : null)).then(value => { settings = readSettings(value); notify(); }).catch(() => {});
}

function subscribe(update: () => void) {
  listen();
  loadSettings();
  window.addEventListener(changed, update);
  return () => window.removeEventListener(changed, update);
}

function snapshot() {
  const now = Date.now();
  const state = { now, standalone: standalone(), installedAt: storedTime(read(storageKeys.installedAt), now, "installed"), hiddenUntil: storedTime(read(storageKeys.hiddenUntil), now, "hidden", settings.hideDays), online: navigator.onLine };
  return JSON.stringify({ route: currentRoute(), installed: isInstalled(state), lookedAround: read(storageKeys.lookedAround) !== null, hiddenUntil: state.hiddenUntil, online: state.online, computer: isComputer({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints }), settings });
}

const serverSnapshot = JSON.stringify({ route: "browser-menu", installed: true, lookedAround: false, hiddenUntil: null, online: true, computer: false, settings: DEFAULT_SETTINGS });

function useInstall() {
  return JSON.parse(useSyncExternalStore(subscribe, snapshot, () => serverSnapshot)) as { route: InstallRoute; installed: boolean; lookedAround: boolean; hiddenUntil: number | null; online: boolean; computer: boolean; settings: InstallSettings };
}

type GuideMode = "install" | "phone";
export function openInstallGuide(mode: GuideMode = "install") { window.dispatchEvent(new CustomEvent("matlao:install-open", { detail: mode })); }

/** Starts the browser's install dialog where it can; otherwise opens the step guide. Call directly from a click. */
function startInstall(route: InstallRoute, place: InstallPlace) {
  count("tapped", place);
  if (route === "in-app-android") { location.href = chromeIntentUrl(location.href); return; }
  const prompt = deferredPrompt;
  if (prompt) {
    deferredPrompt = null; notify();
    void prompt.prompt().then(() => prompt.userChoice).then(choice => {
      if (choice.outcome === "accepted") { count("accepted", place); markInstalled(); } else count("declined", place);
    }).catch(() => openInstallGuide());
    return;
  }
  const install = (navigator as InstallNavigator).install;
  if (route === "prompt" && typeof install === "function") {
    // Web Install API (Chrome and Edge 158+ on computers). The person confirms in the browser's own dialog.
    void install.call(navigator).then(() => { count("accepted", place); markInstalled(); }, () => openInstallGuide());
    return;
  }
  openInstallGuide();
}

function useAppWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !window.isSecureContext || !("serviceWorker" in navigator)) return;
    // Not /sw.js: session.tsx removes that retired preview worker on every load.
    navigator.serviceWorker.register("/app-sw.js", { scope: "/", updateViaCache: "none" }).catch(() => { /* the site works without it */ });
  }, []);
}

const momentEvents: Record<InstallMoment, string> = { post: "matlao:posted", save: "matlao:save", follow: "matlao:follow" };

function useMoment(enabled: boolean) {
  const [moment, setMoment] = useState<InstallMoment | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const handlers = (Object.keys(momentEvents) as InstallMoment[]).map(kind => {
      const handler = (event: Event) => {
        const detail = (event as CustomEvent<{ saved?: boolean; following?: boolean }>).detail;
        if (kind === "save" && detail?.saved !== true) return;
        if (kind === "follow" && detail?.following !== true) return;
        let shown: string[] = [];
        try { const stored = JSON.parse(read(storageKeys.moments) ?? "[]"); if (Array.isArray(stored)) shown = stored.filter(item => typeof item === "string"); } catch { /* start over */ }
        if (shown.includes(kind)) return;
        write(storageKeys.moments, JSON.stringify([...shown, kind]));
        setMoment(kind);
      };
      window.addEventListener(momentEvents[kind], handler);
      return [momentEvents[kind], handler] as const;
    });
    return () => { for (const [name, handler] of handlers) window.removeEventListener(name, handler); };
  }, [enabled]);
  return moment;
}

/** "Get Matlao on your phone" (M-060): a QR code for this site, drawn on the device with no download. */
function PhoneCode({ heading }: { heading: boolean }) {
  const [address, setAddress] = useState("");
  useEffect(() => { setAddress(location.origin + "/"); count("phone_code", "guide"); }, []);
  const matrix = address ? qrMatrix(address) : null;
  if (!matrix) return null;
  const { d, size } = qrPath(matrix);
  return <section className={"mn-install-phone" + (heading ? "" : " alone")} aria-label="Get Matlao on your phone">
    {heading && <h3>Get Matlao on your phone</h3>}
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code for ${address}`} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path d={d} fill="#2a2026" /></svg>
    <p>Point your phone's camera at the code and open the link, then install Matlao from there. Or type <strong>{address.replace(/^https?:\/\//, "").replace(/\/$/, "")}</strong> in your phone's browser.</p>
  </section>;
}

function InstallGuide({ route, computer, phoneCode }: { route: InstallRoute; computer: boolean; phoneCode: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<GuideMode | null>(null);
  useEffect(() => {
    const open = (event: Event) => {
      const next = (event as CustomEvent<GuideMode>).detail === "phone" ? "phone" : "install";
      setMode(next);
      if (next === "install") count("guide", "guide");
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    window.addEventListener("matlao:install-open", open);
    return () => window.removeEventListener("matlao:install-open", open);
  }, []);
  const guide = installSteps(route);
  const showPhone = computer && phoneCode && mode !== null;
  return <dialog ref={dialog} className="mn-install-guide" aria-labelledby="mn-install-guide-title" onClose={() => setMode(null)}>
    {mode === "phone" && showPhone ? <h2 id="mn-install-guide-title">Get Matlao on your phone</h2> : <>
      <h2 id="mn-install-guide-title">{guide.title}</h2>
      <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
      <p className="mn-install-note">Installing adds a Matlao icon to your phone or computer. It uses very little data and you can remove it like any other app.</p>
    </>}
    {showPhone && <PhoneCode key={mode} heading={mode !== "phone"} />}
    <div className="ct-actions">
      {route === "in-app-android" && <a className="ct-button" href="#" onClick={event => { event.preventDefault(); location.href = chromeIntentUrl(location.href); }}>Open in Chrome</a>}
      <button type="button" className="ct-button ct-button-soft" onClick={() => dialog.current?.close()}>Close</button>
    </div>
  </dialog>;
}

/**
 * Tells the style sheet how high the bar and the phone's bottom menu really are, with large text or
 * a second line too, so that the page can end above them (install.css).
 */
function useBarSpace(visible: boolean) {
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!visible || !bar.current) return;
    const element = bar.current, menu = document.querySelector<HTMLElement>(".mn-mobile-nav"), root = document.documentElement.style;
    const measure = () => {
      root.setProperty("--install-bar", element.offsetHeight + "px");
      root.setProperty("--bottom-nav", (menu?.offsetHeight ?? 0) + "px");
    };
    measure();
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watch?.observe(element);
    if (menu) watch?.observe(menu);
    return () => { watch?.disconnect(); root.removeProperty("--install-bar"); root.removeProperty("--bottom-nav"); };
  }, [visible]);
  return bar;
}

/** The dismissible bar and its step guide. Rendered once, in the shell. */
export default function InstallOffer() {
  useAppWorker();
  const pathname = usePathname();
  const dataSaver = useDataSaver();
  const install = useInstall();
  const { settings: switches } = install;
  const state = { now: Date.now(), standalone: false, installedAt: null, hiddenUntil: install.hiddenUntil, online: install.online, lookedAround: install.lookedAround };
  const arrivedOn = useRef(pathname);
  useEffect(() => { if (pathname !== arrivedOn.current && read(storageKeys.lookedAround) === null) { write(storageKeys.lookedAround, "1"); notify(); } }, [pathname]);
  // Moments count only while the offer is not hidden, so a hidden bar does not use them up.
  // A post submitted in Studio is shown on the post page that follows.
  const moment = useMoment(switches.bar && switches.moments && !install.installed && showsOffer({ ...state, lookedAround: true, pathname: "/" }));
  // Saving, following or posting is doing something too.
  const visible = switches.bar && !install.installed && showsOffer({ ...state, lookedAround: install.lookedAround || moment !== null, pathname });
  const place: InstallPlace = moment ? "moment" : "bar";
  useEffect(() => { if (visible) count("shown", place); }, [visible, place]);
  const bar = useBarSpace(visible);
  if (install.installed) return null;
  return <>
    {visible && <aside ref={bar} className="mn-install" aria-label="Install Matlao">
      <Icon name="plus" size={18} />
      <span className="mn-install-text">{offerText(install.route, moment, dataSaver)}</span>
      <button type="button" className="mn-install-go" onClick={() => startInstall(install.route, place)}>{actionLabel(install.route)}</button>
      {install.computer && switches.phoneCode && <button type="button" className="mn-install-go" onClick={() => openInstallGuide("phone")}>Get it on your phone</button>}
      <button type="button" className="mn-install-hide" onClick={() => { count("hidden", place); write(storageKeys.hiddenUntil, String(hideUntil(Date.now(), switches.hideDays))); notify(); }}>{hideLabel(switches.hideDays)}</button>
    </aside>}
    <InstallGuide route={install.route} computer={install.computer} phoneCode={switches.phoneCode} />
  </>;
}

/** Entry of the account menu and the phone's More sheet: always offered until Matlao is installed, whatever the hide says (admins can turn it off). */
export function InstallMenuItem({ hint = true, onPress }: { hint?: boolean; onPress?(): void }) {
  const install = useInstall();
  if (install.installed || !install.settings.menu) return null;
  return <>
    <button type="button" onClick={() => { onPress?.(); startInstall(install.route, "menu"); }}><Icon name={INSTALL_ENTRY.icon} size={19} />{INSTALL_ENTRY.label}</button>
    {hint && <small className="mn-switch-hint">Open Matlao from your home screen, dock or taskbar, like any app.</small>}
  </>;
}
