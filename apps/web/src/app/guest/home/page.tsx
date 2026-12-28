import ConnectedFeed from "@/features/connected/Feed";
import { FirstData } from "@/features/connected/first-data";
import { listMetadata, SiteFacts } from "@/features/connected/public-pages";
import { firstParts } from "@/features/connected/public-reads";
import { featuredPath, FIRST_FEED_PATH } from "@/features/connected/page-paths";

// What a signed-out visitor gets at / (M-175, next.config.ts): the same feed with its first posts already in the page.
export const generateMetadata = () => listMetadata("/", { absolute: "Hairstyles and the people who do them, in Accra | Matlao" },
  "Look through hairstyles made in Accra, see who did each one, where and for how much, and book the people who do them.");
export default async function Page() {
  return <FirstData parts={await firstParts(FIRST_FEED_PATH, featuredPath())}><SiteFacts /><ConnectedFeed /></FirstData>;
}
