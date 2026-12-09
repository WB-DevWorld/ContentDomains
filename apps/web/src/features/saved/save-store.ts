"use client";
import { useSyncExternalStore } from "react";
import {
  actorChangeEvent,
  actorStorageKey,
  requireActor,
} from "../account/actor";
const baseKey = "mane-atlas:saved:v1";
const eventName = "mane-atlas:saved";
const temporary = new Map<string, string>();
function read() {
  const key = actorStorageKey(baseKey);
  try {
    return temporary.get(key) ?? localStorage.getItem(key) ?? "[]";
  } catch {
    return temporary.get(key) ?? "[]";
  }
}
function list(value: string): string[] {
  try {
    const a = JSON.parse(value);
    return Array.isArray(a)
      ? a.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(eventName, cb);
  window.addEventListener(actorChangeEvent, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(eventName, cb);
    window.removeEventListener(actorChangeEvent, cb);
  };
}
export function useSaved() {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  function toggle(slug: string) {
    if (!requireActor()) return;
    const key = actorStorageKey(baseKey);
    const ids = list(read());
    const next = JSON.stringify(
      ids.includes(slug) ? ids.filter((id) => id !== slug) : [...ids, slug],
    );
    try {
      localStorage.setItem(key, next);
      temporary.delete(key);
    } catch {
      temporary.set(key, next);
    }
    window.dispatchEvent(new Event(eventName));
  }
  return {
    ids: list(raw),
    toggle,
    temporary: temporary.has(actorStorageKey(baseKey)),
  };
}
