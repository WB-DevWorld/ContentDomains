"use client";
import { useEffect, useState } from "react";
import { listWorks, worksChange, type SeedWork } from "./review";
export function useWorks() {
  const [works, setWorks] = useState<SeedWork[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () =>
      listWorks()
        .then((items) => {
          if (active) {
            setWorks(items);
            setError("");
            setLoaded(true);
          }
        })
        .catch(() => {
          if (active) {
            setError("This browser could not open its reviewed seed works.");
            setLoaded(true);
          }
        });
    void load();
    const updated = (e: StorageEvent) => {
      if (e.key === worksChange) void load();
    };
    window.addEventListener("storage", updated);
    window.addEventListener(worksChange, load);
    return () => {
      active = false;
      window.removeEventListener("storage", updated);
      window.removeEventListener(worksChange, load);
    };
  }, []);
  return { works, error, loaded };
}
export function useObjectMedia(blob?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const source = URL.createObjectURL(blob);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [blob]);
  return url;
}
