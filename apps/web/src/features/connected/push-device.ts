import { api } from "./api";

// What this device can do with notifications, and how they are switched on. Shared by the choices
// in Activity (PushSettings) and the offer after a first enquiry or order (PushOffer).
export type DevicePush = "unsupported" | "install-first" | "blocked" | "off" | "on";

function iPhoneWithoutInstall() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return apple && !installed;
}

function keyBytes(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

/** The same fingerprint the server gives for a device's address. */
export async function deviceKey(endpoint: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function devicePush(): Promise<{ state: DevicePush; endpoint?: string }> {
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return { state: iPhoneWithoutInstall() ? "install-first" : "unsupported" };
  if (Notification.permission === "denied") return { state: "blocked" };
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  return { state: subscription && Notification.permission === "granted" ? "on" : "off", endpoint: subscription?.endpoint };
}

/** Call straight from a press: iPhone and iPad refuse the question otherwise. */
export async function turnOnPush(csrfToken: string, allowed: () => void): Promise<DevicePush> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  allowed();
  const { publicKey } = await api<{ publicKey: string }>("/api/push/key");
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await api("/api/push/subscriptions", { method: "POST", csrfToken, body: subscription.toJSON() });
  return "on";
}
