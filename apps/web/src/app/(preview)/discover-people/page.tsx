"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { communityAccounts, actorStorageKey } from "@/features/account/actor";
import { useActor } from "@/features/account/useActor";
import { useFollow, FollowButton } from "@/features/social/SocialActions";
import { incomingGraceUntil, setBlocked } from "@/features/account/follows";
import "@/features/account/account.css";
const interests = [...new Set(communityAccounts.map((a) => a.focus))];
export default function People() {
  const actor = useActor();
  const graph = useFollow();
  const [focus, setFocus] = useState<string[]>([]);
  const [clock, setClock] = useState(0);
  const until =
    actor.id === "guest"
      ? 0
      : incomingGraceUntil(actor.id, clock || Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(
      () => setClock(Date.now()),
      Math.max(10, until - Date.now() + 1),
    );
    return () => window.clearTimeout(timer);
  }, [until]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    try {
      const value = JSON.parse(
        localStorage.getItem(actorStorageKey("matlao:interests")) ?? "[]",
      );
      if (Array.isArray(value))
        setFocus(value.filter((v: string) => interests.includes(v)));
    } catch {}
  }, [actor.id]);
  function change(value: string) {
    const next = focus.includes(value)
      ? focus.filter((i) => i !== value)
      : [...focus, value];
    setFocus(next);
    if (actor.id !== "guest")
      try {
        localStorage.setItem(
          actorStorageKey("matlao:interests"),
          JSON.stringify(next),
        );
      } catch {
        setMessage("These choices will last for this visit.");
      }
  }
  const choices = communityAccounts.filter(
    (a) => a.id !== actor.id && (!focus.length || focus.includes(a.focus)),
  );
  return (
    <div className="ac-page">
      <Link className="ac-text" href="/">
        ‹ Back to feed
      </Link>
      <h1>Find your people</h1>
      <p>
        Choose styles you enjoy and follow accounts at your own pace. You can
        return here anytime.
      </p>
      {actor.id !== "guest" && (
        <div className="ac-banner">
          <strong>
            {graph.ids.length} following · {graph.incoming.length} followers
          </strong>
          <p>
            {actor.plan === "Free" && graph.ids.length < 20
              ? until
                ? `An account you followed became unavailable. You can receive new follows until ${new Date(until).toLocaleString()}. Follow ${20 - graph.ids.length} more to stay eligible.`
                : `Follow ${20 - graph.ids.length} more eligible accounts to receive new follows on Free. You can publish now.`
              : "Your account can receive new follows."}
          </p>
        </div>
      )}
      <div className="ac-chips" aria-label="Style interests">
        {interests.map((i) => (
          <button
            aria-pressed={focus.includes(i)}
            key={i}
            onClick={() => change(i)}
          >
            {i}
          </button>
        ))}
      </div>
      <div className="ac-list">
        {choices.map((a) => (
          <div className="ac-person" key={a.id}>
            <span className="ac-initial" aria-hidden="true">
              {a.name.slice(0, 1)}
            </span>
            <div>
              <strong>{a.name}</strong>
              <small>
                {a.focus} ·{" "}
                {a.id.startsWith("editorial-") ? "Editorial preview" : a.kind}
              </small>
              {a.id.startsWith("editorial-") && (
                <Link className="ac-sub" href={"/community/?account=" + a.id}>
                  View collection
                </Link>
              )}
            </div>
            {graph.blocks.includes(a.id) ? (
              <button
                className="ac-text"
                onClick={() => setBlocked(a.id, false)}
              >
                Unblock
              </button>
            ) : (
              <FollowButton makerSlug={a.id} maker={a.name} />
            )}
          </div>
        ))}
      </div>
      <Link className="ac-button" href="/">
        Done
      </Link>
      <p role="status">{message}</p>
    </div>
  );
}
