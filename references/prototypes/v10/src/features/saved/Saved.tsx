"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { accountUrl, getActorId } from "../account/actor";
import { followChangeEvent } from "../account/follows";
import { useActor } from "../account/useActor";
import { worksChange } from "../community/review";
import LookTiles from "./LookTiles";
import { creatorInfo } from "../feed/PostMedia";
import { observePosts } from "../local-posts/post-store";
import { removeBookmarks, savedIds } from "./bookmarks";
import { resolveSaved, type SavedResult } from "./resolve";
import { useSaved } from "./save-store";

function Bookmarks({ actor, keys }: { actor: string; keys: string }) {
  const [result, setResult] = useState<SavedResult>();
  const [checking, setChecking] = useState(false);
  const [search, setSearch] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let version = 0;
    const refresh = async () => {
      const request = ++version;
      setResult(undefined);
      const next = await resolveSaved(savedIds(keys), actor);
      if (request === version && getActorId() === actor) setResult(next);
    };
    void refresh();
    const stop = observePosts(refresh);
    window.addEventListener(followChangeEvent, refresh);
    window.addEventListener(worksChange, refresh);
    return () => {
      version++;
      stop();
      window.removeEventListener(followChangeEvent, refresh);
      window.removeEventListener(worksChange, refresh);
    };
  }, [actor, keys, attempt]);

  if (!result) return <p role="status">Opening saved looks…</p>;
  const { cards, unavailable, unreadable } = result;
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches =
    terms.length === 0
      ? cards
      : cards.filter((card) => {
          const text = [
            card.title,
            card.maker,
            card.kind === "catalogue" ? creatorInfo(card.makerSlug).handle : "",
            card.category,
            card.area,
            ...(card.tags ?? []).map((tag) => "#" + tag),
          ]
            .join(" ")
            .toLowerCase();
          return terms.every((word) => text.includes(word));
        });
  async function clearUnavailable() {
    setChecking(true);
    try {
      const fresh = await resolveSaved(unavailable, actor);
      removeBookmarks(actor, fresh.unavailable);
      retry((n) => n + 1);
    } finally {
      setChecking(false);
    }
  }
  return (
    <>
      {cards.length > 0 && (
        <>
          <div className="mx-toolbar mx-saved-search">
            <form
              role="search"
              aria-label="Search your saved looks"
              onSubmit={(e) => e.preventDefault()}
            >
              <span className="mx-search-symbol">
                <Icon name="search" size={20} />
              </span>
              <input
                type="search"
                aria-label="Search saved looks"
                placeholder="Search saved looks"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSearch("");
                }}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear saved search"
                  onClick={() => setSearch("")}
                >
                  <Icon name="x" size={18} />
                </button>
              )}
            </form>
            <span role="status">
              {matches.length} {matches.length === 1 ? "look" : "looks"}
            </span>
          </div>
          {matches.length ? (
            <LookTiles cards={matches} savedOwner={actor} />
          ) : (
            <section className="empty-state">
              <h2>No saved looks match</h2>
              <button
                type="button"
                className="solid-control"
                onClick={() => setSearch("")}
              >
                Show all saved looks
              </button>
            </section>
          )}
        </>
      )}
      {unavailable.length > 0 && (
        <section className="empty-state" aria-label="Unavailable bookmarks">
          <h2>
            {unavailable.length} saved{" "}
            {unavailable.length === 1 ? "look is" : "looks are"} unavailable
          </h2>
          <p>
            Keep these bookmarks in case access returns, or remove them from
            Saved.
          </p>
          <button
            type="button"
            className="solid-control"
            disabled={checking}
            onClick={clearUnavailable}
          >
            {checking ? "Checking access…" : "Remove unavailable bookmarks"}
          </button>
        </section>
      )}
      {unreadable.length > 0 && (
        <section className="empty-state" aria-label="Unreadable bookmarks">
          <h2>Some bookmarks could not be opened</h2>
          <p>
            Your browser could not read{" "}
            {unreadable.length === 1
              ? "a saved look"
              : unreadable.length + " saved looks"}
            . Your bookmarks are still here.
          </p>
          <button
            type="button"
            className="solid-control"
            onClick={() => retry((n) => n + 1)}
          >
            Try again
          </button>
        </section>
      )}
    </>
  );
}
export default function Saved() {
  const actor = useActor();
  const { ids, temporary } = useSaved();
  const keys = JSON.stringify(ids);
  return (
    <div className="mx-page">
      <header className="mx-header">
        <h1>Saved looks</h1>
        <Link href="/explore/" className="mx-more">
          <Icon name="discover" size={19} />
          Explore
        </Link>
      </header>
      <p className="mx-private">
        Private to {actor.id === "guest" ? "your account" : actor.name} on this
        device.
      </p>
      {temporary && (
        <p role="status">
          Browser storage is unavailable. Changes will last for this visit.
        </p>
      )}
      {actor.id === "guest" ? (
        <div className="empty-state">
          <Icon name="saved" size={30} />
          <h2>Your saved looks live here</h2>
          <Link className="solid-control" href={accountUrl("/saved/")}>
            Choose an account
          </Link>
        </div>
      ) : ids.length > 0 ? (
        <Bookmarks key={actor.id + keys} actor={actor.id} keys={keys} />
      ) : (
        <div className="empty-state">
          <Icon name="saved" size={30} />
          <h2>No saved posts yet</h2>
          <p>Use the bookmark on a look to keep it for later.</p>
          <Link className="solid-control" href="/explore/">
            Discover looks
          </Link>
        </div>
      )}
    </div>
  );
}
