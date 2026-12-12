"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import AccountPortrait from "@/features/account/AccountPortrait";
import { useLowData } from "@/components/Media";
import {
  PortfolioCollections,
  usePortfolio,
} from "@/features/profile/PortfolioCollections";

import { ProfileBio } from "@/features/profile/ProfileBio";
import { useActor } from "@/features/account/useActor";
import { membershipMenuLabel } from "@/features/membership/model";
import { useFollow } from "@/features/social/social-store";
import { accountUrl } from "@/features/account/actor";

function countLabel(count: number, singular: string) {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}
export default function LocalProfile() {
  const actor = useActor();
  const graph = useFollow();
  const portfolio = usePortfolio(actor.id, true);
  const count = [...portfolio.groups.values()].reduce(
    (total, group) => total + group.length,
    0,
  );
  const { enabled, change } = useLowData();
  if (actor.id === "guest")
    return (
      <div className="mn-me">
        <h1>Your profile</h1>
        <p>Choose an account to see your collections and manage your posts.</p>
        <Link className="mn-post-link" href={accountUrl("/me/")}>
          Choose an account
        </Link>
      </div>
    );

  return (
    <div className="mn-me ld-owner">
      <header className="mn-me-head">
        <span className="ld-portrait">
          <AccountPortrait account={actor} size={112} />
        </span>
        <div className="mn-me-intro">
          <h1>{actor.name}</h1>
          <p>
            {actor.kind} · {actor.plan} ·{" "}
            <Link href={accountUrl("/me/")}>Switch account</Link>
          </p>
          <p>
            <Link href="/discover-people/">
              {graph.ids.length} following · {graph.incoming.length} followers
            </Link>
          </p>
          {portfolio.ready && !portfolio.error && (
            <div className="mn-counts">
              <span>{countLabel(count, "post")}</span>
              <span>{countLabel(portfolio.groups.size, "collection")}</span>
            </div>
          )}
        </div>
        <Link href="/studio/" className="mn-post-link">
          <Icon name="plus" size={18} />
          Add post
        </Link>
      </header>
      <ProfileBio ownerId={actor.id} />

      <PortfolioCollections owner={actor.id} portfolio={portfolio} own />

      <nav className="mn-me-links" aria-label="My account">
        <Link href="/discover-people/">
          <Icon name="makers" size={19} /> Find accounts to follow
        </Link>
        <Link href="/activity/">
          <Icon name="activity" size={19} /> Activity and enquiries
        </Link>
        <Link href="/listings/">
          <Icon name="collection" size={19} /> Your products and services
        </Link>
        <Link href="/community/">
          <Icon name="makers" size={19} /> Editorial community
        </Link>
        <Link href="/library/">
          <Icon name="collection" size={19} /> Your library
        </Link>
        <Link href="/plans/">
          <Icon name="user" size={19} />{" "}
          {membershipMenuLabel(actor.id, actor.plan)}
        </Link>
        <Link href="/saved/">
          <Icon name="saved" size={19} />
          Saved posts
        </Link>
        <details className="mn-me-settings">
          <summary>Preview settings</summary>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => change(e.target.checked)}
            />
            <span>
              <strong>Use smaller images</strong>
              <small>Use less data when browsing posts.</small>
            </span>
          </label>
          <p>
            This preview includes fictional accounts, generated images and
            example services. Your posts, comments and saved items stay in this
            browser.
          </p>
          <Link href="/shop/">Shopping area and orders</Link>
          <br />
          <Link href="/admin/">Staff preview</Link>
          <br />
          <a href="/views/" target="_top">
            Compare desktop, tablet and mobile
          </a>
        </details>
      </nav>
    </div>
  );
}
