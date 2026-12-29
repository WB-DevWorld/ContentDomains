"use client";
import { useSyncExternalStore } from "react";
import { current, subscribe, type ShopShown } from "./shop-shown";

// Apart from shop-shown.ts, which the page layout also loads on the server.
export const useShopShown = (): ShopShown => useSyncExternalStore(subscribe, current, () => "unknown");
