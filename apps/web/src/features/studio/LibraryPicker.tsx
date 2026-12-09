"use client";
import { useEffect, useState } from "react";
import {
  listLibrary,
  readLibraryBlob,
  type LibraryItem,
} from "./library-store";

export function useLibraryItems(active: boolean) {
  const [items, setItems] = useState<LibraryItem[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!active) return;
    let current = true;
    const reload = () =>
      listLibrary().then(
        (next) => {
          if (current) {
            setItems(next);
            setError("");
          }
        },
        () => {
          if (current) setError("Your library is unavailable on this device.");
        },
      );
    void reload();
    window.addEventListener("matlao-library-update", reload);
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel("matlao-library-update");
      channel.onmessage = reload;
    } catch {}
    return () => {
      window.removeEventListener("matlao-library-update", reload);
      channel?.close();
      current = false;
    };
  }, [active]);
  return { items, error };
}

export default function LibraryPicker({
  audio,
  onSelect,
}: {
  audio?: boolean;
  onSelect: (item: LibraryItem, blob: Blob) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const { items, error } = useLibraryItems(open);
  const matches = items?.filter(
    (item) => !item.archived && (item.kind === "audio") === Boolean(audio),
  );
  async function choose(item: LibraryItem) {
    setLoading(true);
    setProblem("");
    try {
      const blob = await readLibraryBlob(item);
      onSelect(item, blob);
      setOpen(false);
    } catch {
      setProblem("This file could not be opened.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="st-library-picker">
      <button
        className="st-text-btn"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Close library" : "Choose from library"}
      </button>
      {open && (
        <div className="st-library-list" aria-label="Reusable media">
          {(problem || error) && <p role="alert">{problem || error}</p>}
          {!matches && !error && <p role="status">Opening library…</p>}
          {matches?.length === 0 && (
            <p>
              No {audio ? "recordings" : "photos or videos"} yet. Files you add
              in Create are kept here for reuse.
            </p>
          )}
          {matches?.map((item) => (
            <button
              className="st-secondary"
              type="button"
              key={item.id}
              disabled={loading}
              onClick={() => void choose(item)}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
