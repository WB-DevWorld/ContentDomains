"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import Media, { useLowData } from "@/components/Media";
import { looks, makers } from "@/data/catalog";
import narrationData from "@/data/narrations.json";
import { CardCover } from "../discovery/RelatedWorks";
import type { RelatedCard } from "../discovery/related-pool";
import { Avatar, framesFor } from "../feed/PostMedia";
import { profilePath } from "../profile/portfolio";
import { timeLabel } from "../studio/narration";
import { removeBookmarks } from "./bookmarks";
import { useSaved } from "./save-store";
import "../discovery/gallery.css";

const clips: Record<string, { seconds: number }> = narrationData;

function CreatorCredit({ card }: { card: RelatedCard }) {
  const hasPortrait =
    card.makerSlug === "personal" ||
    makers.some((maker) => maker.makerSlug === card.makerSlug);
  return (
    <div className="mx-credit">
      <Link href={profilePath(card.makerSlug)}>
        {hasPortrait ? (
          <Avatar makerSlug={card.makerSlug} size={25} />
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

function MediaInfo({ card }: { card: RelatedCard }) {
  const video =
    card.kind === "device"
      ? card.post.mediaKind === "video"
      : card.slug === "contour-cornrows";
  // The catalogue clips are public. Never hint at the existence of private member audio.
  const clip = card.kind === "catalogue" ? clips[card.slug] : undefined;
  if (!video && !clip) return null;
  return (
    <span className="mx-media-info">
      {video && (
        <span>
          <Icon name="studio" size={16} />
          Video
        </span>
      )}
      {clip && (
        <span title="Spoken explanation">
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          >
            <path d="M2 8v4M6 4v12M10 1v18M14 6v8M18 9v2" />
          </svg>
          {timeLabel(clip.seconds)}
        </span>
      )}
    </span>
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
  const { enabled: lowData } = useLowData();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const first = cards[0];
  const lead =
    first?.kind === "catalogue" &&
    looks.find((item) => item.slug === first.slug);
  const angles = lead ? framesFor(lead).slice(1, 3) : [];
  const hasSeries = angles.length > 0 && cards.length !== 2;
  return (
    <>
      {!savedOwner && saved.temporary && (
        <p role="status">
          Browser storage is unavailable. Saved looks will last for this visit.
        </p>
      )}
      <div className="mx-photo-wrap">
        <div className="mx-tiles" data-series={hasSeries && !lowData}>
          {cards.map((card, index) => {
            const marked = ids.has(card.slug);
            // Keep secondary photographs out of the initial markup until we know the user's data preference.
            const spread = index === 0 && hasSeries && !lowData;
            const hasDetail = spread && ready;
            return (
              <article
                key={card.slug}
                aria-label={card.title + " by " + card.maker}
              >
                <div className="mx-cover">
                  <Link
                    href={card.href}
                    aria-label={"Explore " + card.title}
                    className="mx-work"
                  >
                    <span className="mx-photos" data-detail={hasDetail}>
                      {card.kind === "catalogue" ? (
                        <Media
                          src={card.image}
                          alt={card.alt}
                          sizes="(max-width: 630px) 49vw, (max-width: 1160px) 32vw, 370px"
                          prioritize={index === 0}
                        />
                      ) : (
                        <CardCover card={card} />
                      )}
                      {hasDetail && (
                        <span className="mx-angles">
                          {angles.map((frame) => (
                            <img
                              key={frame.src}
                              src={frame.src.replace(/\.webp$/, "-sm.webp")}
                              alt={frame.alt}
                              width={320}
                              height={400}
                              loading="lazy"
                              decoding="async"
                            />
                          ))}
                        </span>
                      )}
                      <MediaInfo card={card} />
                    </span>
                    <h3>{card.title}</h3>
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
                  <small>AI concept · Curated by Matlao</small>
                )}
                {card.kind === "catalogue" && <small>AI concept</small>}
                {card.kind === "device" && card.post.sampleMedia && (
                  <small>Illustrative sample</small>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}
