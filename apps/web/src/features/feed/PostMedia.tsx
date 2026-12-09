"use client";

import { useEffect, useRef, useState } from "react";
import type { Look } from "@/data/catalog";
import { useLowData } from "@/components/Media";
import Icon from "@/components/Icon";
import "./post-media.css";

const creators: Record<
  string,
  { handle: string; bio: string; avatar: string }
> = {
  "ama-mensah": {
    handle: "@amabraids",
    bio: "Braider in Osu. Knotless sets, clean sections and the occasional colour experiment.",
    avatar: "ama",
  },
  "naa-adjei": {
    handle: "@naatexture",
    bio: "Coils, locs and natural texture from my chair in East Legon.",
    avatar: "naa",
  },
  "kojo-asare": {
    handle: "@cutsbykojo",
    bio: "Barber in Adabraka. Low tapers and close crops are my favourite part of the day.",
    avatar: "kojo",
  },
  "esi-owusu": {
    handle: "@esiweaves",
    bio: "Braids in Spintex. I like seeing how a change in parting changes the whole look.",
    avatar: "esi",
  },
  "abena-quaye": {
    handle: "@abenaschair",
    bio: "Precision bobs and silk presses in Osu. Always looking for a good side angle.",
    avatar: "abena",
  },
};

const captions: Record<string, string> = {
  "soft-knotless-braids":
    "Clean parts and a soft knotless finish today in Osu. Swipe through for a closer look at the roots. Middle or side part for your next set?",
  "sculpted-coils":
    "Kept the shape rounded and let the coils do their thing. I love how different this cut looks from each side.",
  "low-taper-fade":
    "A low taper for someone who wanted to keep the texture on top. The blend around the ear is my favourite detail.",
  "copper-locs":
    "Copper in the chair today. I took this in warm light to show the colour along the length of the locs.",
  "contour-cornrows":
    "A closer look at the curved parts. I changed the direction of the rows as they came around the head.",
  "silk-press-bob":
    "A clean edge and a soft bend for this bob. Saving the side angle because it shows the shape best.",
};
export function creatorInfo(slug: string) {
  return creators[slug] ?? { handle: "@creator", bio: "", avatar: "sena" };
}
export function postCaption(look: Look) {
  return captions[look.slug] ?? look.description;
}
export function Avatar({
  makerSlug,
  size = 44,
}: {
  makerSlug: string;
  size?: number;
}) {
  return (
    <img
      className="sf-avatar"
      src={"/media/social/" + creatorInfo(makerSlug).avatar + ".webp"}
      alt=""
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        objectFit: "cover",
        borderRadius: "50%",
      }}
    />
  );
}

type Frame = { src: string; alt: string };
function framesFor(look: Look): Frame[] {
  if (look.slug === "soft-knotless-braids")
    return [
      {
        src: "/media/social/braid-process-1.webp",
        alt: "Long knotless braids over the client’s shoulder in a sunlit salon",
      },
      {
        src: "/media/social/braid-process-2.webp",
        alt: "Close view of the stylist’s hands plaiting a braid at a neatly parted section",
      },
      {
        src: "/media/social/braid-process-3.webp",
        alt: "Rear three-quarter view showing the finished braids down the client’s back",
      },
    ];
  return [{ src: look.image, alt: look.alt }];
}
function MediaPhoto({
  frame,
  small,
  primary,
  priority,
}: {
  frame: Frame;
  small: boolean;
  primary: boolean;
  priority: boolean;
}) {
  const isSession = frame.src.includes("/social/");
  const low = frame.src.replace(/\.webp$/, "-sm.webp");
  return (
    <img
      alt={frame.alt}
      width={isSession ? 640 : 448}
      height={isSession ? 800 : 560}
      src={small ? low : frame.src}
      srcSet={
        small
          ? undefined
          : low +
            " " +
            (isSession ? 320 : 256) +
            "w, " +
            frame.src +
            " " +
            (isSession ? 640 : 448) +
            "w"
      }
      sizes={primary ? "(max-width: 650px) 100vw, 620px" : "220px"}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority && primary ? "high" : undefined}
      decoding="async"
    />
  );
}

export function PostMedia({
  look,
  priority = false,
}: {
  look: Look;
  priority?: boolean;
}) {
  const { enabled } = useLowData();
  const frames = framesFor(look);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const skipClick = useRef(false);
  const next = (index + 1) % frames.length;
  function move(step: number) {
    setIndex((old) => (old + step + frames.length) % frames.length);
  }
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  if (look.slug === "contour-cornrows")
    return (
      <figure className="sf-movie">
        <video
          controls
          playsInline
          preload="none"
          poster={enabled ? "/media/cornrows-sm.webp" : look.image}
          aria-label="Silent photo study showing the changing direction of the cornrows"
          width="448"
          height="560"
        >
          <source src="/media/social/cornrow-study.mp4" type="video/mp4" />
        </video>
        <figcaption>Silent photo study · Curved cornrow parting</figcaption>
      </figure>
    );
  return (
    <div
      className={
        "sf-media " + (frames.length > 1 ? "sf-carousel" : "sf-single")
      }
      aria-label={frames.length > 1 ? "Post photos" : "Post photo"}
    >
      <div
        className="sf-media-panels"
        onTouchStart={(e) => {
          skipClick.current = false;
          touchStart.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
          };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          if (!start || frames.length < 2) return;
          const dx = e.changedTouches[0].clientX - start.x,
            dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            skipClick.current = true;
            move(dx < 0 ? 1 : -1);
          }
          touchStart.current = null;
        }}
        onTouchCancel={() => {
          touchStart.current = null;
        }}
      >
        <button
          className="sf-photo-main"
          type="button"
          onClick={() => {
            if (skipClick.current) {
              skipClick.current = false;
              return;
            }
            setOpen(true);
          }}
          aria-label={"View full photo of " + look.title}
        >
          <MediaPhoto
            frame={frames[index]}
            small={enabled}
            primary
            priority={priority}
          />
        </button>
        {frames.length > 1 && !enabled && (
          <button
            type="button"
            className="sf-photo-peek"
            onClick={() => {
              if (skipClick.current) {
                skipClick.current = false;
                return;
              }
              move(1);
            }}
            aria-label="Show next photo"
          >
            <MediaPhoto
              frame={frames[next]}
              small={enabled}
              primary={false}
              priority={priority}
            />
          </button>
        )}
      </div>
      {frames.length > 1 && (
        <>
          <span className="sf-count" aria-live="polite">
            {index + 1} / {frames.length}
          </span>
          <div className="sf-image-controls">
            <button aria-label="Previous post photo" onClick={() => move(-1)}>
              ‹
            </button>
            <button aria-label="Next post photo" onClick={() => move(1)}>
              ›
            </button>
          </div>
        </>
      )}
      <dialog
        ref={dialog}
        className="sf-lightbox"
        aria-label={"Photos from " + look.maker}
        onClose={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") move(1);
          if (e.key === "ArrowLeft") move(-1);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) setOpen(false);
        }}
      >
        {open && (
          <>
            <div className="sf-lightbox-head">
              <span>
                {look.title} · {index + 1}/{frames.length}
              </span>
              <button
                aria-label="Close photo viewer"
                onClick={() => setOpen(false)}
              >
                <Icon name="x" />
              </button>
            </div>
            <img
              className="sf-full-photo"
              src={
                enabled
                  ? frames[index].src.replace(/\.webp$/, "-sm.webp")
                  : frames[index].src
              }
              alt={frames[index].alt}
            />
            {frames.length > 1 && (
              <div className="sf-lightbox-buttons">
                <button onClick={() => move(-1)}>Previous</button>
                <button onClick={() => move(1)}>Next</button>
              </div>
            )}
          </>
        )}
      </dialog>
    </div>
  );
}
