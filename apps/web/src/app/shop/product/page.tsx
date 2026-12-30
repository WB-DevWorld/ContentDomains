import type { Metadata } from "next";
import { headers } from "next/headers";
import ShopProduct from "@/features/connected/ShopProduct";
import { fetchShareProduct, firstParam, previewOrigin, productMetadata } from "@/features/connected/link-preview";
import { FirstData } from "@/features/connected/first-data";
import { shopProductPath } from "@/features/connected/page-paths";
import { PageFacts } from "@/features/connected/PageFacts";
import { siteOrigin } from "@/features/connected/public-pages";
import { firstParts, visitorHeaders } from "@/features/connected/public-reads";
import { indexingOn } from "@/features/connected/site-map";
import { productFacts, type ProductForFacts } from "@/features/connected/structured-data";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Link previews (M-144): the name, price and photo of a product anyone can already open. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [params, requestHeaders] = await Promise.all([searchParams, headers()]);
  const product = await fetchShareProduct(firstParam(params.id), { apiOrigin: process.env.INTERNAL_API_ORIGIN, headers: await visitorHeaders() });
  return productMetadata(product, previewOrigin(process.env, requestHeaders), indexingOn());
}

// M-075: /shop/product/?id=woo-123, a query-string page like /post/?id=.
export default async function Page({ searchParams }: Props) {
  const id = firstParam((await searchParams).id);
  const path = shopProductPath(id ?? "");
  const parts = id ? await firstParts(path) : [];
  const product = (parts[0]?.[1] as { product?: ProductForFacts } | undefined)?.product;
  const origin = await siteOrigin();
  return <FirstData parts={parts}>
    {product && origin && <PageFacts facts={productFacts(product, origin, "/shop/product/?id=" + encodeURIComponent(product.id))} />}
    <ShopProduct />
  </FirstData>;
}
