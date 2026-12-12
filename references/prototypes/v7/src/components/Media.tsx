"use client";
import { useSyncExternalStore } from "react";
const key = "mane-atlas:low-data";
let fallback: boolean | undefined;
function getPreference() {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) return stored === "true";
  } catch {}
  return (
    fallback ??
    Boolean(
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData,
    )
  );
}
function subscribe(cb: () => void) {
  window.addEventListener(key, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(key, cb);
    window.removeEventListener("storage", cb);
  };
}
export function useLowData() {
  const enabled = useSyncExternalStore(subscribe, getPreference, () => false);
  return {
    enabled,
    change: (value: boolean) => {
      fallback = value;
      try {
        localStorage.setItem(key, String(value));
      } catch {}
      window.dispatchEvent(new Event(key));
    },
  };
}
export default function Media({
  src,
  alt,
  hero = false,
  prioritize = false,
  sizes,
}: {
  src: string;
  alt: string;
  hero?: boolean;
  prioritize?: boolean;
  sizes?: string;
}) {
  const { enabled } = useLowData();
  const sessionPhoto = src.startsWith("/media/social/braid-process-");
  const small = src.replace(/\.webp$/, "-sm.webp");
  return (
    <img
      src={enabled ? small : src}
      srcSet={
        enabled
          ? undefined
          : hero
            ? small + " 800w, " + src + " 1600w"
            : sessionPhoto
              ? small + " 320w, " + src + " 640w"
              : small + " 256w, " + src + " 448w"
      }
      sizes={
        sizes ??
        (hero
          ? "(max-width: 700px) 100vw, 85vw"
          : "(max-width: 600px) 48vw, (max-width: 1000px) 40vw, 30vw")
      }
      width={hero ? 1600 : sessionPhoto ? 640 : 448}
      height={hero ? 640 : sessionPhoto ? 800 : 560}
      alt={alt}
      fetchPriority={prioritize ? "high" : undefined}
      loading={prioritize ? "eager" : "lazy"}
      decoding="async"
    />
  );
}
