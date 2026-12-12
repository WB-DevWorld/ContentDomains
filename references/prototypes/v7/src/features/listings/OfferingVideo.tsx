"use client";
import { useEffect, useRef, useState } from "react";
import { listingVideo } from "./video";
export function OfferingVideo({ id }: { id: string }) {
  const [src, setSrc] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const current = useRef(true),
    url = useRef("");
  useEffect(() => {
    current.current = true;
    return () => {
      current.current = false;
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);
  async function play() {
    setBusy(true);
    try {
      const blob = await listingVideo(id);
      if (current.current) {
        url.current = URL.createObjectURL(blob);
        setSrc(url.current);
      }
    } catch (e) {
      if (current.current)
        setMessage(
          e instanceof Error ? e.message : "The video could not be opened.",
        );
    } finally {
      if (current.current) setBusy(false);
    }
  }
  return (
    <div>
      {src ? (
        <video
          className="ml-video"
          controls
          playsInline
          preload="metadata"
          src={src}
          aria-label="Offering video"
        />
      ) : (
        <button disabled={busy} onClick={() => void play()}>
          View listing video
        </button>
      )}
      <small role="status">{message}</small>
    </div>
  );
}
