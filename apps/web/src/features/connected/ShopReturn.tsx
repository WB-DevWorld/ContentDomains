"use client";
import { useEffect } from "react";
import Link from "next/link";

/** Back from Paystack: go to the shop's orders, keeping Paystack's ?reference= so the page checks at once. */
export default function ShopReturn() {
  useEffect(() => { window.location.replace("/shop/" + window.location.search + "#ms-orders"); }, []);
  return <div className="ct-empty" role="status"><h1>Checking your payment…</h1><p><Link href="/shop/#ms-orders">Go to your orders</Link></p></div>;
}
