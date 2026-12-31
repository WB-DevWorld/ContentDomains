import ConnectedFeed from "@/features/connected/Feed";
import { EarlyReads } from "@/features/connected/EarlyReads";
import { FIRST_FEED_PATH } from "@/features/connected/page-paths";
export const metadata = { title: "Feed" };
export default function Home() {
  return <><EarlyReads paths={[FIRST_FEED_PATH]} /><ConnectedFeed /></>;
}
