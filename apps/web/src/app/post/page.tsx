import type { Metadata } from "next";
import { firstParam } from "@/features/connected/link-preview";
import { PostPage } from "@/features/connected/PostPage";
import { forwardPost, postPageMetadata, type Query } from "@/features/connected/public-pages";

type Props = { searchParams: Promise<Query> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return postPageMetadata(firstParam((await searchParams).id));
}

// The first address of a post. A public one forwards to /looks/ (M-175); private links and a member's own posts stay here.
export default async function Page({ searchParams }: Props) {
  const query = await searchParams;
  const id = firstParam(query.id);
  await forwardPost(id, query);
  return <PostPage id={id} privateLink={query.key !== undefined} />;
}
