import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfilePage } from "@/features/connected/ProfilePage";
import { profilePageMetadata } from "@/features/connected/public-pages";
import { idFromAddress } from "@/features/connected/readable-path";

type Props = { params: Promise<{ slug: string }> };
/** A public profile at its readable address (M-175). Only the code at the end counts, so a new name never breaks a link. */
const accountId = async (params: Props["params"]) => idFromAddress((await params).slug) ?? undefined;

export async function generateMetadata({ params }: Props): Promise<Metadata> { return profilePageMetadata(await accountId(params)); }
export default async function Page({ params }: Props) {
  const id = await accountId(params);
  if (!id) notFound();
  return <ProfilePage id={id} />;
}
