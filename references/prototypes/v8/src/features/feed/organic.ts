import type { Look } from "../../data/catalog.ts";
import type { DevicePost } from "../local-posts/post-store.ts";
import type { CuratedItem } from "../community/projection-model.ts";

// Display dates originally supplied with the 12 showcase posts.
const dateBySlug: Record<string, string> = {
  "soft-knotless-braids": "2026-12-07",
  "sculpted-coils": "2026-12-06",
  "low-taper-fade": "2026-12-05",
  "copper-locs": "2026-12-04",
  "contour-cornrows": "2026-12-03",
  "silk-press-bob": "2026-12-02",
  "bantu-knot-map": "2026-12-01",
  "graphic-flat-top": "2026-11-30",
  "plum-rope-twists": "2026-11-29",
  "sculpted-finger-waves": "2026-11-28",
  "curl-burst-fade": "2026-11-27",
  "braided-bridal-chignon": "2026-11-26",
};
const dateLabel = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export function catalogueDate(slug: string) {
  return dateBySlug[slug]
    ? dateLabel.format(new Date(dateBySlug[slug]))
    : "Showcase";
}
export type OrganicEntry = {
  key: string;
  author: string;
  style: string;
  area: string;
  domain: string;
  tags: string[];
  published: number;
} & (
  | { kind: "catalogue"; look: Look }
  | { kind: "member"; post: DevicePost }
  | { kind: "curated"; item: CuratedItem }
);
function tagsOf(text: string) {
  return Array.from(
    new Set(
      Array.from(
        text.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{M}\p{N}_]+)/gu),
        (m) => m[1].toLocaleLowerCase(),
      ),
    ),
  );
}
export function organicEntries(
  catalogue: Look[],
  member: DevicePost[],
  curated: CuratedItem[],
): OrganicEntry[] {
  return [
    ...catalogue.map(
      (look): OrganicEntry => ({
        kind: "catalogue",
        look,
        key: look.slug,
        author: look.makerSlug,
        style: look.category,
        area: look.area,
        domain: look.domain || "Hair",
        tags: look.tags || [],
        published: dateBySlug[look.slug]
          ? Date.parse(dateBySlug[look.slug])
          : 0,
      }),
    ),
    ...member.map(
      (post): OrganicEntry => ({
        kind: "member",
        post,
        key: `device:${post.ownerId || "personal"}:${post.id}`,
        author: post.ownerId || "personal",
        style: post.category || "Hair",
        area: post.locality,
        domain: post.domain || "Hair",
        tags: tagsOf(post.caption),
        published: post.createdAt,
      }),
    ),
    ...curated.map(
      (item): OrganicEntry => ({
        kind: "curated",
        item,
        key: `editorial:${item.work.briefId}`,
        author: item.account.id,
        style: item.account.focus,
        area: item.account.area,
        domain: "Hair",
        tags: tagsOf(item.work.title + " " + item.work.article),
        published: item.work.reviewedAt,
      }),
    ),
  ];
}
export type FeedMode = "discover" | "following" | "surprise";
type Selection = {
  mode: FeedMode;
  maker: string;
  area: string;
  style: string;
  tag: string;
  domain: string;
  interests: string[];
  follows: string[];
  saved: string[];
  seed: number;
};
// A stable per-id draw allows filtering or adding a new eligible post without
// disturbing the relative order of existing cards in this Surprise session.
function draw(id: string, seed: number) {
  let n = seed ^ 0x811c9dc5;
  for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  n ^= n >>> 16;
  n = Math.imul(n, 0x85ebca6b);
  n ^= n >>> 13;
  return n >>> 0;
}
export function rankOrganic(
  pool: OrganicEntry[],
  s: Selection,
): OrganicEntry[] {
  const rows = pool.filter(
    (row) =>
      (s.mode !== "following" || s.follows.includes(row.author)) &&
      (!s.maker || row.author === s.maker) &&
      (!s.area || row.area === s.area) &&
      (s.style === "All styles" || row.style === s.style) &&
      (!s.tag || row.tags.includes(s.tag)) &&
      (s.domain === "All domains" || row.domain === s.domain),
  );
  const latest = (a: OrganicEntry, b: OrganicEntry) =>
    b.published - a.published || a.key.localeCompare(b.key);
  if (s.mode === "following") return rows.sort(latest);
  if (s.mode === "surprise")
    return rows.sort(
      (a, b) =>
        draw(a.key, s.seed) - draw(b.key, s.seed) || a.key.localeCompare(b.key),
    );
  const savedStyles = new Set(
    pool.filter((row) => s.saved.includes(row.key)).map((row) => row.style),
  );
  const scores = new Map(
    rows.map((row) => [
      row.key,
      Number(s.interests.includes(row.style)) * 3 +
        Number(s.follows.includes(row.author)) * 2 +
        Number(savedStyles.has(row.style)),
    ]),
  );
  rows.sort((a, b) => scores.get(b.key)! - scores.get(a.key)! || latest(a, b));
  // Keep preference priority, but do not bury equally relevant member work
  // behind an entire batch of newly approved editorial items.
  for (let i = 2; i < rows.length; i++) {
    if (rows[i].kind !== rows[i - 1].kind || rows[i].kind !== rows[i - 2].kind)
      continue;
    const next = rows.findIndex(
      (row, j) =>
        j > i &&
        row.kind !== rows[i].kind &&
        scores.get(row.key) === scores.get(rows[i].key),
    );
    if (next !== -1) rows.splice(i, 0, rows.splice(next, 1)[0]);
  }
  return rows;
}

const pageSize = 12;
export function organicPage(ordered: OrganicEntry[], page: number) {
  const cards = ordered.slice(0, pageSize * page);
  return {
    cards,
    nextCount: Math.min(pageSize, ordered.length - cards.length),
  };
}
