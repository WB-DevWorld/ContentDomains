"use client";
import { getActorId } from "../account/actor";
import { useActor } from "../account/useActor";
import { matchesLibraryFile } from "./library-labels";
import { useEffect, useState } from "react";
import {
  listLibrary,
  readLibraryBlob,
  type LibraryItem,
} from "./library-store";

export function useLibraryItems(active: boolean) {
  const actor = useActor();
  const [loaded, setLoaded] = useState<{
    owner: string;
    files: LibraryItem[];
  }>();
  const items = loaded?.owner === actor.id ? loaded.files : undefined;
  const [error, setError] = useState("");
  useEffect(() => {
    if (!active || actor.id === "guest") return;
    let current = true;
    let generation = 0;
    const reload = () => {
      const request = ++generation;
      return listLibrary().then(
        (next) => {
          if (current && request === generation) {
            setLoaded({ owner: actor.id, files: next });
            setError("");
          }
        },
        () => {
          if (current && request === generation)
            setError("Your library is unavailable on this device.");
        },
      );
    };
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
  }, [active, actor.id]);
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
  const [query, setQuery] = useState("");
  const available = items?.filter(
    (item) => !item.archived && (item.kind === "audio") === Boolean(audio),
  );
  const matches = available?.filter((item) => matchesLibraryFile(item, query));
  async function choose(item: LibraryItem) {
    const owner = getActorId();
    setLoading(true);
    setProblem("");
    try {
      const blob = await readLibraryBlob(item);
      if (getActorId() !== owner) return;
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
          {!!available?.length && (
            <label>
              Find by name, folder or tag{" "}
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          {(problem || error) && <p role="alert">{problem || error}</p>}
          {!matches && !error && <p role="status">Opening library…</p>}
          {available?.length === 0 && (
            <p>
              No {audio ? "recordings" : "photos or videos"} yet. Files you add
              in Create are kept here for reuse.
            </p>
          )}
          {!!available?.length && !matches?.length && (
            <p>No files match your search.</p>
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
