import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { ConnectedProfile } from "@/features/connected/Destinations";
import { fetchShareAccount, firstParam, previewOrigin, profileMetadata } from "@/features/connected/link-preview";
import { indexingOn } from "@/features/connected/site-map";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Link previews (M-068): visible public profiles only; anything else gets the generic Matlao preview. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [params, requestHeaders] = await Promise.all([searchParams, headers()]);
  const account = await fetchShareAccount(firstParam(params.id), { apiOrigin: process.env.INTERNAL_API_ORIGIN });
  return profileMetadata(account, previewOrigin(process.env, requestHeaders), indexingOn());
}

export default function Page() {
  return <Suspense fallback={<p>Opening the profile…</p>}><ConnectedProfile /></Suspense>;
}
