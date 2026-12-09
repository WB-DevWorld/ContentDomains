"use client";
import { useSyncExternalStore } from "react";
import { actorChangeEvent, requireActor } from "../account/actor";
import {
  savedChange,
  savedSnapshot,
  savedIds,
  temporaryBookmarks,
  toggleBookmark,
} from "./bookmarks";
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(savedChange, cb);
  window.addEventListener(actorChangeEvent, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(savedChange, cb);
    window.removeEventListener(actorChangeEvent, cb);
  };
}
export function useSaved() {
  const raw = useSyncExternalStore(subscribe, savedSnapshot, () => "[]");
  return {
    ids: savedIds(raw),
    toggle(id: string) {
      if (requireActor()) toggleBookmark(id);
    },
    temporary: temporaryBookmarks(),
  };
}
