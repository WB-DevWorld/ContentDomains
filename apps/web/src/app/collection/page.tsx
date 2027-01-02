import { ConnectedPublicCollection } from "@/features/connected/Destinations";
import { EarlyReads } from "@/features/connected/EarlyReads";
import { FirstData } from "@/features/connected/first-data";
import { firstParam } from "@/features/connected/link-preview";
import { collectionPagePath } from "@/features/connected/page-paths";
import type { Query } from "@/features/connected/public-pages";
import { firstParts, signedIn } from "@/features/connected/public-reads";
import { isId } from "@/features/connected/readable-path";

export const metadata = { title: "Collection", robots: { index: false, follow: false } };

// A visitor gets a public collection with its content in the page (M-175). One opened by a private link is
// never read here: the browser asks with the key.
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const id = firstParam(query.id);
  const path = id && isId(id) && query.key === undefined ? collectionPagePath(id) : null;
  return <>
    {path && await signedIn() && <EarlyReads paths={[path]} />}
    <FirstData parts={path ? await firstParts(path) : []}><ConnectedPublicCollection /></FirstData>
  </>;
}
