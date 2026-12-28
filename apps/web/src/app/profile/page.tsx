import type { Metadata } from "next";
import { firstParam } from "@/features/connected/link-preview";
import { ProfilePage } from "@/features/connected/ProfilePage";
import { forwardProfile, profilePageMetadata, type Query } from "@/features/connected/public-pages";

type Props = { searchParams: Promise<Query> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return profilePageMetadata(firstParam((await searchParams).id));
}

// The first address of a profile. A public one forwards to /people/ (M-175); without an id this is the member's own.
export default async function Page({ searchParams }: Props) {
  const query = await searchParams;
  const id = firstParam(query.id);
  await forwardProfile(id, query);
  return <ProfilePage id={id} />;
}
