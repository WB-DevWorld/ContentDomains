"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

function warmCurrentView() {
  if (!("serviceWorker" in navigator) || !navigator.serviceWorker.controller)
    return;
  const media = Array.from(document.images)
    .filter((image) => image.complete && image.naturalWidth && image.currentSrc)
    .map((image) => new URL(image.currentSrc))
    .filter(
      (url) =>
        url.origin === location.origin && url.pathname.startsWith("/media/"),
    )
    .map((url) => url.pathname);
  navigator.serviceWorker.controller.postMessage({
    type: "VIEWED_PUBLIC_PAGE",
    media,
  });
}

export default function PwaState() {
  const pathname = usePathname();
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [updateState, setUpdateState] = useState<"ready" | "applying" | "busy">(
    "ready",
  );
  const requestedReload = useRef(false);
  const studioOpen = pathname === "/studio" || pathname.startsWith("/studio/");

  useEffect(() => {
    const connectionChanged = () => setOffline(!navigator.onLine);
    connectionChanged();
    window.addEventListener("online", connectionChanged);
    window.addEventListener("offline", connectionChanged);
    return () => {
      window.removeEventListener("online", connectionChanged);
      window.removeEventListener("offline", connectionChanged);
    };
  }, []);

  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" ||
      !window.isSecureContext ||
      !("serviceWorker" in navigator)
    )
      return;
    const workers = navigator.serviceWorker;
    const cleanup = new AbortController();
    const options = { signal: cleanup.signal };
    const controllerChanged = () => {
      warmCurrentView();
      if (
        requestedReload.current &&
        !/^\/studio(?:\/|$)/.test(location.pathname)
      ) {
        requestedReload.current = false;
        location.reload();
      }
    };
    workers.addEventListener("controllerchange", controllerChanged, options);
    workers.addEventListener(
      "message",
      (event) => {
        if (event.data?.type === "UPDATE_BUSY") {
          requestedReload.current = false;
          setUpdateState("busy");
        }
      },
      options,
    );
    workers
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        if (cleanup.signal.aborted) return;
        function observeWaiting() {
          if (!registration.waiting || !workers.controller) return;
          setWaiting(registration.waiting);
          setDismissed(false);
          setUpdateState("ready");
        }
        function observeInstall() {
          registration.installing?.addEventListener(
            "statechange",
            observeWaiting,
            options,
          );
          observeWaiting();
        }
        registration.addEventListener("updatefound", observeInstall, options);
        observeInstall();
      })
      .catch(() => {
        // An access-controlled preview, unsupported browser, or private session
        // can decline registration. Online browsing remains available.
      });
    return () => cleanup.abort();
  }, []);

  useEffect(() => {
    warmCurrentView();
  }, [pathname]);

  const showUpdate = Boolean(waiting && !dismissed && !offline);
  if (!offline && !showUpdate) return null;
  let message = "An app update is ready.";
  if (studioOpen)
    message =
      "An update is ready. Save your work and return to your feed to apply it.";
  else if (updateState === "busy")
    message = "Close other Matlao tabs, then try the update again.";
  if (offline)
    message = "You’re offline. Previously opened pages may still be available.";

  function applyUpdate() {
    if (!waiting || studioOpen || offline) return;
    requestedReload.current = true;
    setUpdateState("applying");
    waiting.postMessage({ type: "APPLY_UPDATE" });
  }

  return (
    <aside aria-label="App status" className="mane-pwa-notice">
      <span role="status">{message}</span>
      {showUpdate && !studioOpen && (
        <button
          type="button"
          disabled={updateState === "applying"}
          onClick={applyUpdate}
        >
          {updateState === "applying" ? "Updating…" : "Update now"}
        </button>
      )}
      {showUpdate && (
        <button type="button" onClick={() => setDismissed(true)}>
          Later
        </button>
      )}
      <style>{`
        .mane-pwa-notice { position: fixed; z-index: 100; left: 50%; bottom: max(1rem, env(safe-area-inset-bottom)); transform: translateX(-50%); width: max-content; max-width: calc(100vw - 2rem); display: flex; align-items: center; gap: .5rem; background: #2b1c2a; color: #fff9f4; border: 1px solid #856c7d; border-radius: 1rem; padding: .55rem .9rem; font: 500 .9rem/1.45 system-ui,sans-serif; box-shadow: 0 8px 28px #25151f25; }
        .mane-pwa-notice button { background: transparent; border: 0; color: #ffe1b2; font: inherit; font-weight: 700; white-space: nowrap; cursor: pointer; min-height: 44px; min-width: 44px; padding: .3rem; }
        .mane-pwa-notice button:focus-visible { outline: 2px solid #ffe1b2; outline-offset: 2px; }
        @media (max-width: 767px) { .mane-pwa-notice { bottom: calc(5rem + env(safe-area-inset-bottom)); flex-wrap: wrap; } }
      `}</style>
    </aside>
  );
}
