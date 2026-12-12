"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Icon from "@/components/Icon";
import { useDataSaver } from "./data-saver";
import { actionLabel, chromeIntentUrl, hideUntil, installRoute, installSteps, isInstalled, offerText, showsOffer, storageKeys, storedTime, type InstallMoment, type InstallRoute } from "./install-rules";
import "./install.css";

// App install offer and worker (M-053). Rules live in install-rules.ts.

type PromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type InstallNavigator = Navigator & { standalone?: boolean; install?: () => Promise<unknown> };

const changed = "matlao:install-state";
let deferredPrompt: PromptEvent | null = null;
let listening = false;

function read(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } }
function notify() { window.dispatchEvent(new Event(changed)); }

function standalone() {
  return ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"].some(mode => window.matchMedia?.(`(display-mode: ${mode})`).matches)
    || (navigator as InstallNavigator).standalone === true;
}

function markInstalled() { write(storageKeys.installedAt, String(Date.now())); notify(); }

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); deferredPrompt = event as PromptEvent; notify(); });
  window.addEventListener("appinstalled", () => { deferredPrompt = null; markInstalled(); });
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  window.addEventListener("storage", event => { if (event.key?.startsWith("matlao:install")) notify(); });
  // A launch of the installed app tells this browser that Matlao is installed here.
  if (standalone()) markInstalled();
}
if (typeof window !== "undefined") listen();

function subscribe(update: () => void) {
  listen();
  window.addEventListener(changed, update);
  return () => window.removeEventListener(changed, update);
}

function snapshot() {
  const now = Date.now();
  const route = installRoute({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, hasPrompt: deferredPrompt !== null, hasWebInstall: typeof (navigator as InstallNavigator).install === "function" });
  const state = { now, standalone: standalone(), installedAt: storedTime(read(storageKeys.installedAt), now, "installed"), hiddenUntil: storedTime(read(storageKeys.hiddenUntil), now, "hidden"), online: navigator.onLine };
  return [route, isInstalled(state) ? 1 : 0, state.hiddenUntil ?? 0, state.online ? 1 : 0].join("|");
}

function parse(value: string) {
  const [route, installed, hidden, online] = value.split("|");
  return { route: route as InstallRoute, installed: installed === "1", hiddenUntil: Number(hidden) || null, online: online === "1" };
}

function useInstall() {
  return parse(useSyncExternalStore(subscribe, snapshot, () => "browser-menu|1|0|1"));
}

export function openInstallGuide() { window.dispatchEvent(new Event("matlao:install-open")); }

/** Starts the browser's install dialog where it can; otherwise opens the step guide. Call directly from a click. */
function startInstall(route: InstallRoute) {
  if (route === "in-app-android") { location.href = chromeIntentUrl(location.href); return; }
  const prompt = deferredPrompt;
  if (prompt) {
    deferredPrompt = null; notify();
    void prompt.prompt().then(() => prompt.userChoice).then(choice => { if (choice.outcome === "accepted") markInstalled(); }).catch(() => openInstallGuide());
    return;
  }
  const install = (navigator as InstallNavigator).install;
  if (route === "prompt" && typeof install === "function") {
    // Web Install API (Chrome and Edge 158+ on computers). The person confirms in the browser's own dialog.
    void install.call(navigator).then(() => markInstalled(), () => openInstallGuide());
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

function InstallGuide({ route }: { route: InstallRoute }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = () => { if (!dialog.current?.open) dialog.current?.showModal(); };
    window.addEventListener("matlao:install-open", open);
    return () => window.removeEventListener("matlao:install-open", open);
  }, []);
  const guide = installSteps(route);
  return <dialog ref={dialog} className="mn-install-guide" aria-labelledby="mn-install-guide-title">
    <h2 id="mn-install-guide-title">{guide.title}</h2>
    <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
    <p className="mn-install-note">Installing adds a Matlao icon to your phone or computer. It uses very little data and you can remove it like any other app.</p>
    <div className="ct-actions">
      {route === "in-app-android" && <a className="ct-button" href="#" onClick={event => { event.preventDefault(); location.href = chromeIntentUrl(location.href); }}>Open in Chrome</a>}
      <button type="button" className="ct-button ct-button-soft" onClick={() => dialog.current?.close()}>Close</button>
    </div>
  </dialog>;
}

/** The dismissible bar and its step guide. Rendered once, in the shell. */
export default function InstallOffer() {
  useAppWorker();
  const pathname = usePathname();
  const dataSaver = useDataSaver();
  const install = useInstall();
  const state = { now: Date.now(), standalone: false, installedAt: null, hiddenUntil: install.hiddenUntil, online: install.online };
  const visible = !install.installed && showsOffer({ ...state, pathname });
  // Moments count only while the offer is not hidden, so a hidden bar does not use them up.
  // A post submitted in Studio is shown on the post page that follows.
  const moment = useMoment(!install.installed && showsOffer({ ...state, pathname: "/" }));
  if (install.installed) return null;
  return <>
    {visible && <aside className="mn-install" aria-label="Install Matlao">
      <Icon name="plus" size={18} />
      <span className="mn-install-text">{offerText(install.route, moment, dataSaver)}</span>
      <button type="button" className="mn-install-go" onClick={() => startInstall(install.route)}>{actionLabel(install.route)}</button>
      <button type="button" className="mn-install-hide" onClick={() => { write(storageKeys.hiddenUntil, String(hideUntil(Date.now()))); notify(); }}>Hide for 7 days</button>
    </aside>}
    <InstallGuide route={install.route} />
  </>;
}

/** Account menu entry: always offered until Matlao is installed, whatever the 7-day hide says. */
export function InstallMenuItem() {
  const install = useInstall();
  if (install.installed) return null;
  return <>
    <button type="button" onClick={() => startInstall(install.route)}><Icon name="plus" size={19} />Install Matlao</button>
    <small className="mn-switch-hint">Open Matlao from your home screen, dock or taskbar, like any app.</small>
  </>;
}
