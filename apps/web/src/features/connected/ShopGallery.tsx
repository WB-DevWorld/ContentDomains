"use client";
import { useEffect, useRef, useState } from "react";
import { ShopPhoto } from "./ShopParts";
import type { ShopPicture } from "./shop-catalog";

export type ShopImage = ShopPicture;

/**
 * A product's photos (M-144): swipe or scroll on touch, arrows and thumbnails for everyone else,
 * and "2 / 5" so nobody misses the rest. `show` is the photo of the chosen option, if it has one.
 */
export default function ShopGallery({ images, title, category, show }: { images: ShopImage[]; title: string; category: string; show: string | null }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const last = images.length - 1;
  function go(next: number, smooth = true) {
    const box = track.current;
    const to = Math.max(0, Math.min(last, next));
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    box?.scrollTo({ left: to * box.clientWidth, behavior: smooth && !still ? "smooth" : "instant" });
    setIndex(to);
  }
  const wanted = show ? images.findIndex(image => image.src === show) : -1;
  useEffect(() => {
    const box = track.current;
    if (wanted < 0 || !box) return;
    box.scrollTo({ left: wanted * box.clientWidth, behavior: "instant" });
    setIndex(wanted);
  }, [wanted]);
  return <section className="shp-gallery" aria-label="Product photos">
    <div className="shp-stage">
      <div className="shp-track" role="group" aria-label={title + " photos"} tabIndex={last > 0 ? 0 : undefined} ref={track} onScroll={event => { const box = event.currentTarget; if (box.clientWidth) setIndex(Math.max(0, Math.min(last, Math.round(box.scrollLeft / box.clientWidth)))); }}>
        {images.length ? images.map((image, at) => <div key={image.src} className="shp-slide" aria-hidden={at !== index || undefined}><ShopPhoto src={image.src} alt={image.alt || title} category={category} size={800} first={at === 0} sizes={image.sizes} shown="(max-width: 760px) 100vw, 640px" /></div>)
          : <div className="shp-slide"><ShopPhoto src={null} alt={title} category={category} size={800} /></div>}
      </div>
      {last > 0 && <>
        <span className="shp-count" aria-live="polite"><span className="ms-sr">Photo </span>{index + 1} / {images.length}</span>
        <button type="button" className="shp-arrow is-back" disabled={index === 0} aria-label="Previous photo" onClick={() => go(index - 1)}><span aria-hidden="true">‹</span></button>
        <button type="button" className="shp-arrow is-next" disabled={index === last} aria-label="Next photo" onClick={() => go(index + 1)}><span aria-hidden="true">›</span></button>
      </>}
    </div>
    {last > 0 && <div className="ms-thumbs" role="group" aria-label="Choose a photo">
      {images.map((image, at) => <button type="button" key={image.src} aria-pressed={at === index} aria-label={`Photo ${at + 1} of ${images.length}`} onClick={() => go(at)}><ShopPhoto src={image.src} sizes={image.sizes} category={category} size={72} /></button>)}
    </div>}
  </section>;
}
