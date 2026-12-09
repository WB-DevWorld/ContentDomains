"use client";
import Link from "next/link";
import Media from "@/components/Media";
import { looks, type Look } from "@/data/catalog";
import { useFollow } from "@/features/social/SocialActions";
import { useHiddenPosts } from "@/features/activity/useActivity";
import { relatedWorks } from "./ranking";

export default function RelatedWorks({ look }: { look: Look }) {
  const { blockedPeers } = useFollow();
  const hidden = useHiddenPosts();
  const groups = relatedWorks(
    look,
    looks.filter(
      (item) =>
        !blockedPeers.includes(item.makerSlug) && !hidden.includes(item.slug),
    ),
  );
  return (
    <div className="ld-related">
      {groups.map(({ title, items }) => (
        <section key={title} aria-label={title}>
          <h2>{title}</h2>
          <div className="ld-related-grid">
            {items.map((item) => (
              <Link href={"/look/" + item.slug + "/"} key={item.slug}>
                <Media
                  src={item.image}
                  alt={item.alt}
                  sizes="(max-width:640px) 42vw, 280px"
                />
                <strong>{item.title}</strong>
                <small>
                  {item.maker} · {item.area}
                </small>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
