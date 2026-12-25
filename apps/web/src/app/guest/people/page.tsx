import { ConnectedPeople } from "@/features/connected/People";
import { FirstData } from "@/features/connected/first-data";
import { listMetadata } from "@/features/connected/public-pages";
import { firstParts } from "@/features/connected/public-reads";
import { peoplePath } from "@/features/connected/page-paths";

// What a signed-out visitor gets at /people/ (M-175, next.config.ts).
export const generateMetadata = () => listMetadata("/people/", "Stylists, salons and hair lovers", "Find stylists and salons sharing their work on Matlao, and see their collections.");
export default async function Page() {
  return <FirstData parts={await firstParts(peoplePath({}))}><ConnectedPeople /></FirstData>;
}
