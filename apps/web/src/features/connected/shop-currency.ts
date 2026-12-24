"use client";
import { useSyncExternalStore } from "react";

// M-157: the currency a shopper sees the shop in. A choice on this device, offered only while the
// API says dollars are on; until someone chooses, every request and page is as it was, in cedis.
export type ShopCurrency = "GHS" | "USD";
export const SHOP_CURRENCIES: { code: ShopCurrency; label: string }[] = [{ code: "GHS", label: "Cedis (GHS)" }, { code: "USD", label: "US dollars (USD)" }];
export const currencyName = (code: ShopCurrency) => (code === "USD" ? "US dollars" : "cedis");

const KEY = "matlao:shop-currency";
/** Anything but a kept "USD" is cedis. */
export const parseCurrency = (value: string | null | undefined): ShopCurrency => (value === "USD" ? "USD" : "GHS");

/** Adds the choice to a shop address. Cedis add nothing, so that request stays the same. */
export function withCurrency(path: string, currency: ShopCurrency): string {
  return currency === "GHS" ? path : path + (path.includes("?") ? "&" : "?") + "currency=" + currency;
}

/** The choice for this visit, for when the device cannot keep it. */
let chosen: ShopCurrency | null = null;
function subscribe(refresh: () => void) {
  const changed = () => { chosen = null; refresh(); };
  window.addEventListener(KEY, refresh);
  window.addEventListener("storage", changed);
  return () => { window.removeEventListener(KEY, refresh); window.removeEventListener("storage", changed); };
}
export function readCurrency(): ShopCurrency {
  if (chosen) return chosen;
  try { return parseCurrency(localStorage.getItem(KEY)); } catch { return "GHS"; }
}
export function chooseCurrency(currency: ShopCurrency) {
  chosen = currency;
  try { localStorage.setItem(KEY, currency); } catch { /* kept for this visit only */ }
  window.dispatchEvent(new Event(KEY));
}
export function useShopCurrency(): ShopCurrency { return useSyncExternalStore(subscribe, readCurrency, () => "GHS"); }
