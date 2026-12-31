import type { Offering, Page, PublicProfile } from "./contracts";
import { FirstData } from "./first-data";
import { EarlyReads } from "./EarlyReads";
import { profileBookingPath, profileOfferingsPath, profilePagePath, profileReviewsPath } from "./page-paths";
import { PageFacts } from "./PageFacts";
import { ConnectedProfile } from "./ProfilePortfolio";
import { siteOrigin } from "./public-pages";
import { firstParts, signedIn } from "./public-reads";
import { isId } from "./readable-path";
import { profileFacts } from "./structured-data";

export async function ProfilePage({ id }: { id: string | undefined }) {
  const paths = id && isId(id) ? [profilePagePath(id), profileOfferingsPath(id), profileBookingPath(id), profileReviewsPath(id)] : [];
  const parts = paths.length ? await firstParts(...paths) : [];
  const answer = (path: string) => parts.find(([address]) => address === path)?.[1];
  const profile = id ? answer(profilePagePath(id)) as PublicProfile | undefined : undefined;
  const offerings = id ? answer(profileOfferingsPath(id)) as Page<Offering> | undefined : undefined;
  const origin = await siteOrigin();
  return <>
    {paths.length > 0 && await signedIn() && <EarlyReads paths={paths} />}
    <FirstData parts={parts}>
      {profile && !profile.deactivated && origin && <PageFacts facts={profileFacts(profile, offerings?.items ?? [], origin)} />}
      <ConnectedProfile profileId={id} />
    </FirstData>
  </>;
}
