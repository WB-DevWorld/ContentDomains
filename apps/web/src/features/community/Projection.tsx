"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSaved } from "../saved/save-store";
import { useHiddenPosts } from "../activity/useActivity";
import { useActor } from "../account/useActor";
import { followChangeEvent, getFollows, isBlocked } from "../account/follows";
import {
  curatedProjection,
  type CuratedFilters,
  type CuratedItem,
} from "./projection-model";
import { WorkCard, useWorks } from "./Community";
import "./community.css";

export function useCuratedProjection(filters: CuratedFilters) {
  const actor = useActor();
  const hidden = useHiddenPosts();
  const { works } = useWorks();
  const [, setGraph] = useState(0);
  const [seed, setSeed] = useState(0);
  useEffect(() => {
    const update = () => setGraph((n) => n + 1);
    window.addEventListener(followChangeEvent, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(followChangeEvent, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  useEffect(() => {
    if (filters.mode === "surprise")
      setSeed(Math.floor(Math.random() * 2 ** 31));
  }, [filters.mode]);
  // A graph revision rebuilds block/follow eligibility even when the filter text did not change.

  return curatedProjection(
    works.filter((w) => !hidden.includes("editorial:" + w.briefId)),
    { ...filters, surpriseSeed: filters.surpriseSeed || seed },
    getFollows(actor.id),
    actor.id,
    isBlocked,
  );
}
export function CuratedResults({ items }: { items: CuratedItem[] }) {
  if (!items.length) return null;
  return (
    <section className="community-projection" aria-label="Matlao-curated looks">
      <h2>From the curated accounts</h2>
      <div className="community-media-grid">
        {items.map(({ account, work }) => (
          <article key={work.briefId}>
            <WorkCard work={work} account={account} />
            <Link
              className="community-credit"
              href={"/community/?account=" + encodeURIComponent(account.id)}
            >
              {account.name}
            </Link>
            <small>AI-generated concept · {account.area}, Ghana</small>
          </article>
        ))}
      </div>
    </section>
  );
}

export function SavedCurated() {
  const { ids } = useSaved();
  const items = useCuratedProjection({});
  return (
    <CuratedResults
      items={items.filter((entry) =>
        ids.includes("editorial:" + entry.work.briefId),
      )}
    />
  );
}
