import type { Look } from "../../data/catalog.ts";
import { getAccount } from "../account/actor.ts";
import { findBrief, seedAccount } from "../community/seed.ts";
import type { SeedWork } from "../community/review.ts";
import { type DevicePost, devicePostPath } from "../local-posts/post-store.ts";

type Base = Pick<
  Look,
  | "slug"
  | "makerSlug"
  | "category"
  | "tags"
  | "maker"
  | "area"
  | "title"
  | "alt"
> & { href: string };
export type RelatedCard = Base &
  (
    | { kind: "device"; post: DevicePost }
    | { kind: "catalogue"; image: string }
    | { kind: "editorial"; image: Blob }
  );

export function deviceCard(post: DevicePost): RelatedCard {
  const owner = post.ownerId ?? "personal";
  const tags = Array.from(
    new Set(
      Array.from(
        post.caption.matchAll(/(?:^|\s)#([\p{L}\p{M}\p{N}_]+)/gu),
        (m) => m[1].toLowerCase(),
      ),
    ),
  );
  return {
    kind: "device",
    slug: "device:" + owner + ":" + post.id,
    makerSlug: owner,
    category: post.category ?? "",
    tags,
    maker: getAccount(owner).name,
    area: post.locality,
    title: post.title || post.collection,
    alt: post.alt,
    href: devicePostPath(post),
    post,
  };
}
export function relatedPool(
  catalogue: readonly Look[],
  posts: readonly DevicePost[],
  reviewed: readonly SeedWork[],
  blocked: readonly string[],
  hidden: readonly string[],
): RelatedCard[] {
  const catalogCards: RelatedCard[] = catalogue.map((p) => ({
    ...p,
    kind: "catalogue",
    href: "/look/" + p.slug + "/",
  }));
  const deviceCards = posts
    .filter((p) => p.deviceVisible === true && (p.domain ?? "Hair") === "Hair")
    .map(deviceCard);
  const editorialCards: RelatedCard[] = reviewed.flatMap((work) => {
    const brief = findBrief(work.briefId),
      account = brief && seedAccount(brief.accountId);
    if (!account || !work.reviewedAt) return [];
    return [
      {
        kind: "editorial",
        slug: "editorial:" + work.briefId,
        makerSlug: account.id,
        maker: account.name,
        title: work.title,
        alt: work.alt,
        area: account.area,
        category: account.focus,
        tags: [],
        image: work.image,
        href:
          "/community/?account=" +
          encodeURIComponent(account.id) +
          "&work=" +
          encodeURIComponent(work.briefId),
      },
    ];
  });
  return [...deviceCards, ...editorialCards, ...catalogCards].filter(
    (c) => !blocked.includes(c.makerSlug) && !hidden.includes(c.slug),
  );
}
