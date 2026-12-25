import { ConnectedCollections } from "@/features/connected/Destinations";
import { FirstData } from "@/features/connected/first-data";
import { listMetadata } from "@/features/connected/public-pages";
import { firstParts } from "@/features/connected/public-reads";
import { PUBLIC_COLLECTIONS_PATH } from "@/features/connected/page-paths";

// What a signed-out visitor gets at /collections/ (M-175, next.config.ts).
export const generateMetadata = () => listMetadata("/collections/", "Hairstyle collections", "Collections of hairstyles put together by people on Matlao.");
export default async function Page() {
  return <FirstData parts={await firstParts(PUBLIC_COLLECTIONS_PATH)}><ConnectedCollections /></FirstData>;
}
