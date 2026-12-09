"use client";

import { useEffect, useRef, useState } from "react";
import type { Look } from "@/data/catalog";
import { useLowData } from "@/components/Media";
import Icon from "@/components/Icon";
import { slideGesture, slideIndex, angleIndex } from "./slide";
import "./post-media.css";

const creators: Record<
  string,
  { handle: string; bio: string; avatar: string }
> = {
  "ama-mensah": {
    handle: "@amabraids",
    bio: "Osu • I save every braid idea I see. Currently into clean lines and a little colour.",
    avatar: "ama",
  },
  "naa-adjei": {
    handle: "@naatexture",
    bio: "Coils, locs and little discoveries in East Legon.",
    avatar: "naa",
  },
  "kojo-asare": {
    handle: "@cutsbykojo",
    bio: "Adabraka • Low tapers and close crops always catch my eye.",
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
    "I keep coming back to these braids 🤎 Would you go for a middle or a side part?",
  "sculpted-coils":
    "The way these coils catch the light! Saving this one for later.",
  "low-taper-fade":
    "It’s the little detail around the ear for me. What caught your eye?",
  "copper-locs":
    "I sent this copper shade to my sister and now we both want it.",
  "contour-cornrows":
    "Can we talk about the way these rows curve? I had to look twice.",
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
export function framesFor(look: Look): Frame[] {
  if (look.slug === "soft-knotless-braids")
    return [
      {
        src: "/media/social/braid-process-1.webp",
        alt: "Long knotless braids over one shoulder in natural light",
      },
      {
        src: "/media/social/braid-process-2.webp",
        alt: "Hands weaving a braid at a neatly divided section of hair",
      },
      {
        src: "/media/social/braid-process-3.webp",
        alt: "Rear three-quarter view showing the finished braids falling over the shoulders",
      },
    ];
  return [{ src: look.image, alt: look.alt }];
}
function MediaPhoto({
  frame,
  small,
  priority,
}: {
  frame: Frame;
  small: boolean;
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
      sizes="(max-width: 650px) 100vw, 620px"
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
  );
}

export function PostMedia({
  look,
  priority = false,
  onFrameChange,
}: {
  look: Look;
  priority?: boolean;
  onFrameChange?: (index: number) => void;
}) {
  const { enabled } = useLowData();
  const frames = framesFor(look);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const skipClick = useRef(false);

  useEffect(() => {
    function readAngle() {
      if (location.pathname.replace(/\/$/, "") === "/look/" + look.slug) {
        setIndex(angleIndex(location.search, frames.length));
      }
    }
    readAngle();
    window.addEventListener("popstate", readAngle);
    return () => window.removeEventListener("popstate", readAngle);
  }, [look.slug, frames.length]);
  useEffect(() => {
    onFrameChange?.(index);
  }, [onFrameChange, index]);
  const swipes = {
    onTouchStart: (e: React.TouchEvent) => {
      if (e.touches.length !== 1) {
        touchStart.current = null;
        return;
      }
      skipClick.current = false;
      touchStart.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const start = touchStart.current;
      if (!start || frames.length < 2) return;
      const dx = e.changedTouches[0].clientX - start.x,
        dy = e.changedTouches[0].clientY - start.y;
      const step = slideGesture(dx, dy);
      if (step) {
        skipClick.current = true;
        move(step);
      }
      touchStart.current = null;
    },
    onTouchCancel: () => {
      touchStart.current = null;
    },
  };
  function move(step: number) {
    setIndex((old) => slideIndex(old, step, frames.length));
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
        <figcaption>Silent video · AI concept</figcaption>
      </figure>
    );
  return (
    <div
      className={
        "sf-media " + (frames.length > 1 ? "sf-carousel" : "sf-single")
      }
      role="group"
      aria-roledescription={frames.length > 1 ? "carousel" : undefined}
      aria-label={frames.length > 1 ? "Post photos" : "Post photo"}
      onKeyDown={(e) => {
        if (
          !open &&
          frames.length > 1 &&
          (e.key === "ArrowRight" || e.key === "ArrowLeft")
        ) {
          e.preventDefault();
          move(e.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      <div className="sf-media-panels" data-frame={index} {...swipes}>
        <button
          className="sf-photo-main"
          type="button"
          onClick={(event) => {
            if (skipClick.current && event.detail !== 0) {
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
            priority={priority}
          />
        </button>
      </div>
      {frames.length > 1 && (
        <>
          <span className="sf-count" aria-live="polite" aria-atomic="true">
            <span className="sf-sr">Photo </span>
            {index + 1}
            <span aria-hidden="true"> / </span>
            <span className="sf-sr"> of </span>
            {frames.length}
          </span>
          <div className="sf-paging" role="group" aria-label="Browse photos">
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => move(-1)}
            >
              <Icon
                name="next"
                size={21}
                style={{ transform: "rotate(180deg)" }}
              />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => move(1)}
            >
              <Icon name="next" size={21} />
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
              <span aria-live="polite">
                <strong>{look.maker}</strong> · {look.title} · {index + 1}/
                {frames.length}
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
              {...swipes}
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
