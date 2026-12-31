import type { Post } from "./contracts";
import { FirstData } from "./first-data";
import { EarlyReads } from "./EarlyReads";
import { postPagePath, postPageParts } from "./page-paths";
import { PageFacts } from "./PageFacts";
import ConnectedPost from "./Post";
import { sharedPost, siteOrigin } from "./public-pages";
import { firstParts, signedIn } from "./public-reads";
import { isId } from "./readable-path";
import { postFacts } from "./structured-data";

/** `privateLink`: opened with a link key, so nothing is read on the server and the browser asks with the key. */
export async function PostPage({ id, privateLink = false }: { id: string | undefined; privateLink?: boolean }) {
  const parts = id && isId(id) && !privateLink ? await firstParts(postPagePath(id)) : [];
  const page = parts[0]?.[1] as { post: Post } | undefined;
  const origin = await siteOrigin();
  return <>
    {id && isId(id) && !privateLink && await signedIn() && <EarlyReads paths={[postPagePath(id)]} />}
    <FirstData parts={page ? [...parts, ...postPageParts(page)] : []}>
      {page && origin && <PageFacts facts={postFacts(page.post, origin, (await sharedPost(id))?.author.kind)} />}
      <ConnectedPost postId={id} />
    </FirstData>
  </>;
}
