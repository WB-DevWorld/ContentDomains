"use client";
import { useSyncExternalStore } from "react";
import { marketConfig, marketEvent, readMarket } from "./catalog";
function subscribe(refresh: () => void) {
  window.addEventListener(marketEvent, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(marketEvent, refresh);
    window.removeEventListener("storage", refresh);
  };
}
export function useMarket() {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => readMarket() + "|" + JSON.stringify(marketConfig()),
    () => "",
  );
  return snapshot.split("|")[0];
}
