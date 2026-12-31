"use client";
import { useEffect, useRef, useState } from "react";
import { initials } from "./Shell";

/** A person's picture. Their initials show when there is none, and when it cannot be loaded. The frame around it sets the size. */
export function Portrait({ url, name, size, lazy = false }: { url?: string; name: string; size?: number; lazy?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const image = useRef<HTMLImageElement>(null);
  // In a page the server drew, the photo can fail before this code runs.
  useEffect(() => { if (url && image.current?.complete && image.current.naturalWidth === 0) setFailed(url); }, [url]);
  if (!url || failed === url) return <span aria-hidden="true">{initials(name)}</span>;
  return <img ref={image} src={url} alt="" width={size} height={size} loading={lazy ? "lazy" : undefined} decoding={lazy ? "async" : undefined} onError={() => setFailed(url)} />;
}
