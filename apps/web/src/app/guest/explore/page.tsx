import { ConnectedExplore } from "@/features/connected/ExploreGrid";
import { FirstData } from "@/features/connected/first-data";
import { listMetadata, type Query } from "@/features/connected/public-pages";
import { firstParts } from "@/features/connected/public-reads";
import { firstParam } from "@/features/connected/link-preview";
import { exploreChoice, explorePath, featuredPath } from "@/features/connected/page-paths";

// What a signed-out visitor gets at /explore/ (M-175, next.config.ts), with the results of the search in its address.
export const generateMetadata = () => listMetadata("/explore/", "Explore hairstyles", "Find braids, locs, cuts and more by style and place, with the people who do them.");
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const choice = exploreChoice({ get: name => firstParam(query[name]) ?? null });
  const paths = [explorePath(choice), ...(choice.q ? [] : [featuredPath(undefined, choice.area)])];
  return <FirstData parts={await firstParts(...paths)}><ConnectedExplore /></FirstData>;
}
