"use client";

import Link from "next/link";
import Icon from "@/components/Icon";
import Media from "@/components/Media";
import { makers } from "@/data/catalog";
import { CardCover } from "../discovery/RelatedWorks";
import type { RelatedCard } from "../discovery/related-pool";
import { Avatar } from "../feed/PostMedia";
import { profilePath } from "../profile/portfolio";
import { removeBookmarks } from "./bookmarks";
import { useSaved } from "./save-store";
import "../discovery/gallery.css";

function CreatorCredit({ card }: { card: RelatedCard }) {
  const hasPortrait =
    card.makerSlug === "personal" ||
    makers.some((maker) => maker.makerSlug === card.makerSlug);
  return (
    <div className="mx-credit">
      <Link href={profilePath(card.makerSlug)}>
        {hasPortrait ? (
          <Avatar makerSlug={card.makerSlug} size={24} />
        ) : (
          <span className="mx-initial" aria-hidden="true">
            {card.maker.slice(0, 1)}
          </span>
        )}
        <span>{card.maker}</span>
      </Link>
      {card.area && <span className="mx-place">{card.area}</span>}
    </div>
  );
}

export default function LookTiles({
  cards,
  savedOwner,
}: {
  cards: RelatedCard[];
  savedOwner?: string;
}) {
  const saved = useSaved();
  const ids = new Set(saved.ids);
  return (
    <>
      {!savedOwner && saved.temporary && (
        <p role="status">
          Browser storage is unavailable. Saved looks will last for this visit.
        </p>
      )}
      <div className="mx-tiles">
        {cards.map((card, index) => {
          const marked = ids.has(card.slug);
          return (
            <article key={card.slug}>
              <div className="mx-cover">
                <Link href={card.href} aria-label={"Explore " + card.title}>
                  {card.kind === "catalogue" ? (
                    <Media
                      src={card.image}
                      alt={card.alt}
                      sizes="(max-width: 630px) 47vw, (max-width: 1160px) 30vw, 280px"
                      prioritize={index === 0}
                    />
                  ) : (
                    <CardCover card={card} />
                  )}
                  <h3>{card.title}</h3>
                  {card.kind === "device" &&
                    card.post.mediaKind === "video" && (
                      <span className="mx-video">
                        <Icon name="studio" size={16} />
                        Video
                      </span>
                    )}
                </Link>
                <button
                  type="button"
                  className="mx-bookmark"
                  aria-pressed={marked}
                  aria-label={(marked ? "Unsave " : "Save ") + card.title}
                  onClick={() =>
                    savedOwner
                      ? removeBookmarks(savedOwner, [card.slug])
                      : saved.toggle(card.slug)
                  }
                >
                  <Icon name="saved" size={19} fill={marked} />
                </button>
              </div>
              <CreatorCredit card={card} />
              {card.kind === "editorial" && (
                <small>AI-generated concept · Matlao-curated</small>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
