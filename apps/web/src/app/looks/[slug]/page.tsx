import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostPage } from "@/features/connected/PostPage";
import { postPageMetadata } from "@/features/connected/public-pages";
import { idFromAddress } from "@/features/connected/readable-path";

type Props = { params: Promise<{ slug: string }> };
/** A public post at its readable address (M-175). Only the code at the end counts, so a changed title never breaks a link. */
const postId = async (params: Props["params"]) => idFromAddress((await params).slug) ?? undefined;

export async function generateMetadata({ params }: Props): Promise<Metadata> { return postPageMetadata(await postId(params)); }
export default async function Page({ params }: Props) {
  const id = await postId(params);
  if (!id) notFound();
  return <PostPage id={id} />;
}
