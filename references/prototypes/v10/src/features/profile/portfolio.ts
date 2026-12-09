import { looks, type Look } from "../../data/catalog.ts";
import { seedAccount } from "../community/seed.ts";
import { devicePostPath, type DevicePost } from "../local-posts/post-store.ts";

export function profilePath(owner: string, collection = "") {
  const id = encodeURIComponent(owner);
  const name = encodeURIComponent(collection);
  if (looks.some((look) => look.makerSlug === owner))
    return "/maker/" + id + "/" + (name ? "#collection=" + name : "");
  if (seedAccount(owner)) return "/community/?account=" + id;
  return "/post/?owner=" + id + (name ? "&collection=" + name : "");
}

export type PortfolioItem =
  | {
      kind: "catalogue";
      key: string;
      name: string;
      title: string;
      detail: string;
      area: string;
      href: string;
      look: Look;
    }
  | {
      kind: "device";
      key: string;
      name: string;
      title: string;
      detail: string;
      area: string;
      href: string;
      post: DevicePost;
    };

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function workLocation(locality = "", country = "") {
  const name = /^[a-z]{2}$/i.test(country)
    ? (countryNames.of(country.toUpperCase()) ?? country)
    : country;
  return [...new Set([locality.trim(), name].filter(Boolean))].join(", ");
}

export function portfolioCollections(
  owner: string,
  posts: DevicePost[],
  hidden: readonly string[],
  manage = false,
) {
  const groups = new Map<string, PortfolioItem[]>();
  function add(item: PortfolioItem) {
    const group = groups.get(item.name);
    if (group) group.push(item);
    else groups.set(item.name, [item]);
  }
  for (const post of posts) {
    const author = post.ownerId ?? "personal";
    const key = "device:" + author + ":" + post.id;
    if (
      author !== owner ||
      (!manage && (!post.deviceVisible || hidden.includes(key)))
    )
      continue;
    let detail = post.category || "Look";
    if (hidden.includes(key)) detail = "Hidden from public view";
    else if (!post.deviceVisible) detail = "Only you";
    add({
      kind: "device",
      key,
      name: post.collection,
      title: post.title || post.collection,
      detail,
      area: workLocation(post.locality, post.country),
      href: devicePostPath(post),
      post,
    });
  }
  for (const look of looks) {
    if (look.makerSlug !== owner || hidden.includes(look.slug)) continue;
    add({
      kind: "catalogue",
      key: look.slug,
      name: look.collection,
      title: look.title,
      detail: look.category,
      area: workLocation(look.area, look.country),
      href: "/look/" + encodeURIComponent(look.slug) + "/",
      look,
    });
  }
  return groups;
}
