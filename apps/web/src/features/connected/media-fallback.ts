"use client";
import { useEffect } from "react";

/**
 * A Matlao photo that cannot be loaded (storage down, file gone) shows its tile's plain
 * background instead of the browser's broken-image box. Its alt text stays for screen readers,
 * and it shows again by itself once a later load works.
 */
export function useMediaFallback() {
  useEffect(() => {
    function mark(event: Event) {
      const img = event.target;
      if (!(img instanceof HTMLImageElement) || !img.currentSrc.includes("/api/media/")) return;
      if (event.type === "error") img.setAttribute("data-media-failed", "");
      else img.removeAttribute("data-media-failed");
    }
    // Image load and error events do not bubble: listen while they travel down.
    document.addEventListener("error", mark, true);
    document.addEventListener("load", mark, true);
    // Photos that failed before this ran.
    document.querySelectorAll<HTMLImageElement>('img[src*="/api/media/"]').forEach(img => {
      if (img.complete && img.naturalWidth === 0) img.setAttribute("data-media-failed", "");
    });
    return () => { document.removeEventListener("error", mark, true); document.removeEventListener("load", mark, true); };
  }, []);
}
