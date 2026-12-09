import { looks } from "../../data/catalog.ts";
import { getAccount } from "../account/actor.ts";
import { isBlocked } from "../account/follows.ts";
import { hiddenPostIds } from "../activity/activity-store.ts";
import { findBrief } from "../community/seed.ts";
import { readReviewedWork } from "../community/review.ts";
import { relatedPool, type RelatedCard } from "../discovery/related-pool.ts";
import { readDevicePost } from "../local-posts/post-store.ts";

const sources = { readDevicePost, readReviewedWork, hiddenPostIds, isBlocked };
export type SavedResult = {
  cards: RelatedCard[];
  unavailable: string[];
  unreadable: string[];
};

export async function resolveSaved(
  ids: readonly string[],
  actor: string,
  source = sources,
): Promise<SavedResult> {
  const unique = [...new Set(ids)];
  const hidden = new Set(source.hiddenPostIds());
  const pending = unique.map(async (key): Promise<RelatedCard | undefined> => {
    if (actor === "guest" || hidden.has(key)) return;
    if (key.startsWith("editorial:")) {
      const id = key.slice("editorial:".length);
      const brief = findBrief(id);
      if (!brief || source.isBlocked(actor, brief.accountId)) return;
      const work = await source.readReviewedWork(id);
      if (work?.briefId === id) return relatedPool([], [], [work], [], [])[0];
      return;
    }
    if (key.startsWith("device:")) {
      const match = /^device:([^:]+):(.+)$/.exec(key);
      if (!match) return;
      const [, owner, id] = match;
      if (getAccount(owner).id === "guest" || source.isBlocked(actor, owner))
        return;
      const post = await source.readDevicePost(owner, id);
      if (post && post.id === id && (post.ownerId ?? "personal") === owner)
        return relatedPool([], [post], [], [], [])[0];
      return;
    }
    const look = looks.find((item) => item.slug === key);
    if (look) return relatedPool([look], [], [], [], [])[0];
  });
  const rows = await Promise.allSettled(pending);
  const result: SavedResult = { cards: [], unavailable: [], unreadable: [] };
  const hiddenNow = new Set(source.hiddenPostIds());
  rows.forEach((row, i) => {
    const key = unique[i];
    if (hiddenNow.has(key)) result.unavailable.push(key);
    else if (row.status === "rejected") result.unreadable.push(key);
    else if (row.value && !source.isBlocked(actor, row.value.makerSlug))
      result.cards.push(row.value);
    else result.unavailable.push(key);
  });
  return result;
}
