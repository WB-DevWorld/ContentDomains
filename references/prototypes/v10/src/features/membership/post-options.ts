"use client";
import { hiddenCommercialPost } from "./post-policy";
import { useFollow } from "../social/social-store";
import { useHiddenPosts } from "../activity/useActivity";
import { devicePostPath } from "../local-posts/post-store";
import { looks } from "@/data/catalog";
import { useActor } from "@/features/account/useActor";
import {
  useLocalPosts,
  type DevicePost,
} from "@/features/local-posts/DevicePosts";
import { getAccount } from "@/features/account/actor";
import type { PostRef } from "./model";
export type SelectablePost = PostRef & {
  owner: string;
  refuseAlternatives?: boolean;
};
export function usePostOptions(): SelectablePost[] {
  const actor = useActor();
  const { posts } = useLocalPosts("feed");
  const { blockedPeers } = useFollow();
  const hidden = useHiddenPosts();
  const local = posts
    .filter((p) => p.deviceVisible === true)
    .map((p: DevicePost & { ownerId?: string; actorId?: string }) => {
      const owner = p.ownerId ?? p.actorId ?? "personal";
      return {
        id: p.id,
        title: p.title,
        own: owner === actor.id,
        owner,
        creator: getAccount(owner).name,
        href: devicePostPath(p),
        category: p.category || "Hair",
        country: p.country,
        area: p.locality,
        published: p.createdAt,
        refuseAlternatives: p.refuseAlternatives,
      };
    });
  return [
    ...local,
    ...looks.map((p) => ({
      id: p.slug,
      title: p.title,
      own: p.makerSlug === actor.id,
      owner: p.makerSlug,
      creator: p.maker,
      href: "/look/" + p.slug + "/",
      category: p.category,
      country: "GH",
      area: p.area,
      image: p.image,
    })),
  ].filter(
    (p) =>
      !blockedPeers.includes(p.owner) &&
      !hiddenCommercialPost(p.id, p.owner, "published" in p, hidden),
  );
}
