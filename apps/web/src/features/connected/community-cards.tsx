"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import type { CoverImage, PublicPerson } from "./contracts";
import { collectionPath, profilePath } from "./mode";
import { FollowControl } from "./PostActions";
import { useSession } from "./session";
import { initials } from "./Shell";
import "./community-cards.css";

/**
 * Image-led cards for Community, People and Collections (M-094). Each card leads with the
 * latest public photos, so the grids show what people make rather than a list of names.
 */

function plural(count: number, one: string, many: string) { return count.toLocaleString("en-GH") + " " + (count === 1 ? one : many); }

export function personKind(person: PublicPerson) {
  if (person.curated) return "Curated by Matlao";
  return person.kind === "organization" ? "Organisation" : "Personal";
}

function Mosaic({ covers, label, fallback }: { covers: CoverImage[]; label: string; fallback: string }) {
  const shown = covers.slice(0, 3);
  return <div className="cc-mosaic" data-count={shown.length} aria-hidden="true">
    {shown.length ? shown.map((cover, index) => <img key={cover.url} src={cover.url} alt="" loading="lazy" decoding="async"
      width={cover.width} height={cover.height} className={index === 0 ? "cc-mosaic-lead" : undefined} />)
      : <span className="cc-mosaic-empty" title={label}>{fallback}</span>}
  </div>;
}

export function PersonCard({ person, label }: { person: PublicPerson; label?: ReactNode }) {
  const { session } = useSession();
  const own = session?.account.id === person.id;
  const posts = person.publishedCount ?? 0;
  const href = profilePath(person.id);
  return <article className="cc-card cc-person">
    <Link className="cc-cover" href={href} tabIndex={-1} aria-hidden="true">
      <Mosaic covers={person.covers ?? []} label={person.displayName} fallback={initials(person.displayName)} />
    </Link>
    <div className="cc-body">
      <span className="cc-avatar" aria-hidden="true">{person.portraitUrl ? <img src={person.portraitUrl} alt="" loading="lazy" decoding="async" /> : initials(person.displayName)}</span>
      <div className="cc-text">
        <h2><Link href={href}>{person.displayName}</Link></h2>
        <p>{[personKind(person), plural(posts, "post", "posts"), typeof person.followerCount === "number" ? plural(person.followerCount, "follower", "followers") : ""].filter(Boolean).join(" · ")}{label && <> · {label}</>}</p>
      </div>
      {session && !own ? <FollowControl accountId={person.id} name={person.displayName} following={!!person.followedByViewer} />
        : !session ? <Link className="cc-view" href={href}>View<span className="sf-sr"> {person.displayName}</span></Link> : null}
    </div>
    {!!person.collections?.length && <ul className="cc-tags" aria-label={"Collections by " + person.displayName}>
      {person.collections.slice(0, 3).map(name => <li key={name}>{name}</li>)}
    </ul>}
  </article>;
}

export type CollectionSummary = { id: string; name: string; publishedCount: number; owner: { id: string; displayName: string }; covers?: CoverImage[] };

export function CollectionCard({ collection }: { collection: CollectionSummary }) {
  const href = collectionPath(collection.id);
  return <article className="cc-card cc-collection">
    <Link className="cc-cover" href={href} tabIndex={-1} aria-hidden="true">
      <Mosaic covers={collection.covers ?? []} label={collection.name} fallback={initials(collection.name)} />
      <span className="cc-count">{plural(collection.publishedCount, "look", "looks")}</span>
    </Link>
    <div className="cc-text">
      <h2><Link href={href}>{collection.name}</Link></h2>
      <p>By <Link href={profilePath(collection.owner.id)}>{collection.owner.displayName}</Link></p>
    </div>
  </article>;
}

export function CardSkeletons({ count = 6 }: { count?: number }) {
  return <div className="cc-grid" aria-hidden="true">{Array.from({ length: count }, (_, index) => <div className="cc-card cc-skeleton" key={index}><div className="cc-mosaic" /><div className="cc-skeleton-line" /><div className="cc-skeleton-line short" /></div>)}</div>;
}
