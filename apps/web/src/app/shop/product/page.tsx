import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import ShopProduct from "@/features/connected/ShopProduct";
import { fetchShareProduct, firstParam, previewOrigin, productMetadata } from "@/features/connected/link-preview";
import { indexingOn } from "@/features/connected/site-map";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Link previews (M-144): the name, price and photo of a product anyone can already open. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [params, requestHeaders] = await Promise.all([searchParams, headers()]);
  const product = await fetchShareProduct(firstParam(params.id), { apiOrigin: process.env.INTERNAL_API_ORIGIN });
  return productMetadata(product, previewOrigin(process.env, requestHeaders), indexingOn());
}

// M-075: /shop/product/?id=woo-123, a query-string page like /post/?id=.
export default function Page() {
  return <Suspense fallback={<p>Opening the product…</p>}><ShopProduct /></Suspense>;
}
