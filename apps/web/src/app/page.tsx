import Feed from "@/features/feed/Feed";
import ConnectedFeed from "@/features/connected/Feed";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Feed" };
export default function Home() {
  return isPreview ? <Feed /> : <ConnectedFeed />;
}
