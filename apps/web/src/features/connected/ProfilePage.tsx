import type { Offering, Page, PublicProfile } from "./contracts";
import { FirstData } from "./first-data";
import { profileBookingPath, profileOfferingsPath, profilePagePath, profileReviewsPath } from "./page-paths";
import { PageFacts } from "./PageFacts";
import { ConnectedProfile } from "./ProfilePortfolio";
import { siteOrigin } from "./public-pages";
import { firstParts } from "./public-reads";
import { isId } from "./readable-path";
import { profileFacts } from "./structured-data";

export async function ProfilePage({ id }: { id: string | undefined }) {
  const parts = id && isId(id) ? await firstParts(profilePagePath(id), profileOfferingsPath(id), profileBookingPath(id), profileReviewsPath(id)) : [];
  const answer = (path: string) => parts.find(([address]) => address === path)?.[1];
  const profile = id ? answer(profilePagePath(id)) as PublicProfile | undefined : undefined;
  const offerings = id ? answer(profileOfferingsPath(id)) as Page<Offering> | undefined : undefined;
  const origin = await siteOrigin();
  return <FirstData parts={parts}>
    {profile && !profile.deactivated && origin && <PageFacts facts={profileFacts(profile, offerings?.items ?? [], origin)} />}
    <ConnectedProfile profileId={id} />
  </FirstData>;
}
