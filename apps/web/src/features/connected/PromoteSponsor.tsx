"use client";
import Link from "next/link";
import { BackLink, type Mine, type WalletBrief } from "./promote-shared";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { SponsorSpots, SponsoredPages, useSponsorSpotsData } from "./SponsorSpots";
import { viewerScope } from "./social-scope";

// Sponsor a page (M-132) on its own page (M-148): it is for businesses, not for a first promotion.
export default function PromoteSponsor() { return <AccountRequired><Sponsor /></AccountRequired>; }

function Sponsor() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, scope);
  const wallet = useResource<WalletBrief>(session ? "/api/wallet" : null, scope);
  const reads = useSponsorSpotsData(session ? scope : null);
  const failed = mine.error || reads.catalogue.error;
  if (failed) return <div className="ct-page"><Problem message={failed} retry={() => { mine.reload(); reads.catalogue.reload(); }} /></div>;
  if (!mine.data || !reads.catalogue.data || !session) return <div className="ct-page"><Loading text="Opening the pages you can sponsor…" /></div>;
  return <div className="ct-page prm-page prm-narrow">
    <BackLink href="/promote/">Promote</BackLink>
    <header className="prm-head"><h1>Sponsor a page</h1><p>Show “Presented by” and your name at the top of a page for the days you choose. It never changes the order of a list. <Link href="/help/rankings/">Why sponsorship doesn’t change rankings</Link></p></header>
    {!mine.data.canBuy ? <p className="ct-muted">{mine.data.buyReason}</p> : reads.catalogue.data.checkout.soldHere === false ? <p className="mb-test" role="note">{reads.catalogue.data.checkout.reason}</p> : !reads.catalogue.data.enabled ? <p className="ct-muted">Sponsoring a page isn’t open right now.</p>
      : <SponsorSpots csrfToken={session.csrfToken} accountName={session.account.displayName} reads={reads} posts={mine.data.posts} walletMinor={wallet.data?.payPromotions ? wallet.data.balanceMinor : null} done={wallet.reload} />}
    <SponsoredPages csrfToken={session.csrfToken} mine={reads.mine} done={wallet.reload} />
  </div>;
}
