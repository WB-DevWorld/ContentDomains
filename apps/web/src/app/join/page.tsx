import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import JoinMatlao from "@/features/connected/Join";
import { fetchInviter, firstParam, inviteMetadata, previewOrigin } from "@/features/connected/link-preview";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Invite link previews (M-090): WhatsApp shows "Ama invited you to Matlao" with the app icon. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [params, requestHeaders] = await Promise.all([searchParams, headers()]);
  const code = firstParam(params.code) ?? null, ref = firstParam(params.ref) ?? null;
  const inviterName = await fetchInviter(code ?? ref, { apiOrigin: process.env.INTERNAL_API_ORIGIN });
  return inviteMetadata(inviterName, previewOrigin(process.env, requestHeaders), { code, ref });
}

export default function JoinPage() {
  return <Suspense fallback={null}><JoinMatlao /></Suspense>;
}
