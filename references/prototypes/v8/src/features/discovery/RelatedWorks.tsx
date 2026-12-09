"use client";
import Link from "next/link";
import Media from "@/components/Media";
import { looks, type Look } from "@/data/catalog";
import { useFollow } from "../social/social-store";
import { useHiddenPosts } from "../activity/useActivity";
import {
  useLocalPosts,
  DevicePostCover,
  type DevicePost,
} from "../local-posts/DevicePosts";
import { useWorks, useObjectMedia } from "../community/useWorks";
import { relatedWorks } from "./ranking";
import { relatedPool, deviceCard, type RelatedCard } from "./related-pool";
import "../look/detail.css";

function ReviewedCover({ image, alt }: { image: Blob; alt: string }) {
  const url = useObjectMedia(image);
  return url ? <img loading="lazy" src={url} alt={alt} /> : null;
}
export function CardCover({ card }: { card: RelatedCard }) {
  if (card.kind === "device") return <DevicePostCover post={card.post} />;
  if (card.kind === "editorial")
    return <ReviewedCover image={card.image} alt={card.alt} />;
  return (
    <Media
      src={card.image}
      alt={card.alt}
      sizes="(max-width:640px) 42vw, 280px"
    />
  );
}
export default function RelatedWorks(
  props: { look: Look } | { post: DevicePost },
) {
  const { blockedPeers } = useFollow(),
    hidden = useHiddenPosts();
  const { posts } = useLocalPosts("feed"),
    { works } = useWorks();
  const current = "look" in props ? props.look : deviceCard(props.post);
  if (blockedPeers.includes(current.makerSlug) || hidden.includes(current.slug))
    return null;
  const groups = relatedWorks(
    current,
    relatedPool(looks, posts, works, blockedPeers, hidden),
  );
  if (!groups.length) return null;
  return (
    <div className="ld-related">
      {groups.map(({ title, items }) => (
        <section key={title} aria-label={title}>
          <h2>{title}</h2>
          <div className="ld-related-grid">
            {items.map((item) => (
              <Link href={item.href} key={item.slug}>
                <CardCover card={item} />
                <strong>{item.title}</strong>
                <small>
                  {item.maker}
                  {item.area ? " · " + item.area : ""}
                  {item.kind === "editorial" ? " · Curated concept" : ""}
                </small>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
