import type { Look } from "../../data/catalog.ts";

type ComparableWork = Pick<Look, "slug" | "makerSlug" | "category" | "tags">;
export function relatedWorks<T extends ComparableWork>(
  current: ComparableWork,
  available: readonly T[],
) {
  const seen = new Set([current.slug]);
  const rest = available.filter((item) => {
    if (seen.has(item.slug)) return false;
    seen.add(item.slug);
    return true;
  });
  const sameAuthor = rest.filter(
    (look) => look.makerSlug === current.makerSlug,
  );
  const others = rest.filter((look) => look.makerSlug !== current.makerSlug);
  function score(look: ComparableWork) {
    const overlap = (look.tags ?? []).filter((tag) =>
      current.tags?.includes(tag),
    ).length;
    return (
      (current.category &&
      look.category.toLowerCase() === current.category.toLowerCase()
        ? 5
        : 0) + overlap
    );
  }
  return [
    { title: "More from this creator", items: sameAuthor.slice(0, 3) },
    {
      title: "More like this",
      items: others
        .filter((look) => score(look) > 0)
        .sort((a, b) => score(b) - score(a))
        .slice(0, 3),
    },
    {
      title: "Explore something different",
      items: others.filter((look) => score(look) === 0).slice(0, 3),
    },
  ].filter((group) => group.items.length);
}

/** Preference-free order. Filtering the result preserves the user's explicit choices. */
export function shuffledIds(ids: string[], random = Math.random) {
  const result = [...ids];
  for (let tail = result.length - 1; tail > 0; tail--) {
    const selected = Math.floor(random() * (tail + 1));
    [result[tail], result[selected]] = [result[selected], result[tail]];
  }
  return result;
}

export function rankForViewer(
  items: Look[],
  interests: string[],
  follows: string[],
  saved: string[],
  catalogue: Look[],
) {
  const savedStyles = new Set(
    catalogue.filter((p) => saved.includes(p.slug)).map((p) => p.category),
  );
  function score(post: Look) {
    return (
      Number(interests.includes(post.category)) * 3 +
      Number(follows.includes(post.makerSlug)) * 2 +
      Number(savedStyles.has(post.category))
    );
  }
  return [...items].sort((a, b) => score(b) - score(a));
}
