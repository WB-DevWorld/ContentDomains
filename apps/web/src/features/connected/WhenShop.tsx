"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { isShopPath } from "./shop-shown";
import { useShopShown } from "./use-shop-shown";

/** Something that belongs to the Shop: it is there only for people who have one (M-218). */
export function WhenShop({ children, otherwise = null }: { children: ReactNode; otherwise?: ReactNode }) {
  return <>{useShopShown() === "on" ? children : otherwise}</>;
}

/** A link in a policy or help text. Where the Shop is hidden, a link to one of its pages is only its words. */
export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  const shop = useShopShown();
  return isShopPath(href) && shop !== "on" ? <>{children}</> : <Link href={href}>{children}</Link>;
}
