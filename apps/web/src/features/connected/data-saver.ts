"use client";
import { useSyncExternalStore } from "react";

// Data Saver (v10 integration map; owner message 11 December 2026). A device
// preference, never account identity. It follows the browser's Save-Data or
// reduced-data hint until the person chooses, and the server snapshot is false.
const key = "matlao:data-saver";

function browserHint() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData) || window.matchMedia?.("(prefers-reduced-data: reduce)").matches === true;
}

function current() {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) return stored === "true";
  } catch { /* storage unavailable */ }
  return browserHint();
}

function subscribe(notify: () => void) {
  window.addEventListener(key, notify);
  window.addEventListener("storage", notify);
  return () => { window.removeEventListener(key, notify); window.removeEventListener("storage", notify); };
}

export function setDataSaver(enabled: boolean) {
  try { localStorage.setItem(key, String(enabled)); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(key));
}

export function useDataSaver() {
  return useSyncExternalStore(subscribe, current, () => false);
}
