import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import ConnectedPost from "@/features/connected/Post";
import { fetchSharePost, firstParam, postMetadata, previewOrigin } from "@/features/connected/link-preview";
import { indexingOn } from "@/features/connected/site-map";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Link previews (M-068): public posts only; anything else gets the generic Matlao preview. The link key is never read here. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [params, requestHeaders] = await Promise.all([searchParams, headers()]);
  const post = await fetchSharePost(firstParam(params.id), { apiOrigin: process.env.INTERNAL_API_ORIGIN });
  return postMetadata(post, previewOrigin(process.env, requestHeaders), indexingOn());
}

export default function Page() {
  return <Suspense fallback={<p>Opening post…</p>}><ConnectedPost /></Suspense>;
}
