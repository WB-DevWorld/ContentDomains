"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getActorId, getActorPlan } from "../account/actor";
import { useFollow } from "../social/social-store";
import { isBlocked } from "../account/follows";
import { useActor } from "../account/useActor";
import { useCommercial, transact } from "./store";
import {
  canCountAppearance,
  day,
  deadline,
  effectivePlan,
  recentAppearances,
  type Commercial,
  type Feature,
  type PostRef,
} from "./model";
import { usePostOptions } from "./post-options";
import { formatTime } from "./Common";
import "./benefits.css";

function useMatching(query = "", category = "", area = "", country = "GH") {
  const { state } = useCommercial(),
    actor = useActor();
  const { blockedPeers } = useFollow();
  const posts = usePostOptions(),
    ids = new Set(posts.map((p) => p.id));
  const used = new Set<string>(),
    now = Date.now(),
    needle = query.toLowerCase().trim();
  return state.campaigns
    .filter((c) => {
      const p = c.post;
      if (
        !ids.has(p.id) ||
        isBlocked(actor.id, p.owner ?? "") ||
        blockedPeers.includes(c.payer)
      )
        return false;
      if (
        c.status !== "Approved" ||
        !c.start ||
        now < c.start ||
        now >= deadline(c) ||
        c.country !== country ||
        (c.area && c.area !== area)
      )
        return false;
      if (
        p.owner !== c.payer &&
        p.owner &&
        (state.accounts[p.owner]?.allowPromotion === false ||
          isBlocked(c.payer, p.owner))
      )
        return false;
      if (category && category !== "All looks" && category !== p.category)
        return false;
      if (
        needle &&
        ![p.title, p.category, p.creator, p.area]
          .join(" ")
          .toLowerCase()
          .includes(needle)
      )
        return false;
      if (used.has(p.id)) return false;
      used.add(p.id);
      return true;
    })
    .slice(0, 3);
}
export function useSponsoredPostIds(
  query = "",
  category = "",
  area = "",
  country = "GH",
) {
  return useMatching(query, category, area, country).map((c) => c.post.id);
}
export function SponsoredResults({
  query = "",
  category = "",
  area = "",
  country = "GH",
}: {
  query?: string;
  category?: string;
  area?: string;
  country?: string;
}) {
  const found = useMatching(query, category, area, country);
  if (!found.length) return null;
  return (
    <aside aria-label="Sponsored posts" className="mb-placement">
      {found.map((c) => (
        <div key={c.id} className="mb-campaign">
          <small>Advertisement · Paid for by {c.payerName}</small>
          <div className="mb-post">
            {c.post.image && <img src={c.post.image} alt="" loading="lazy" />}
            <div>
              <Link href={c.post.href}>
                <strong>{c.post.title}</strong>
              </Link>
              <br />
              <small>
                Created by {c.post.creator} · {c.post.area}
              </small>
            </div>
          </div>
        </div>
      ))}
    </aside>
  );
}
function FeaturedCircle({
  id,
  viewer,
  name,
  selected,
  onClick,
}: {
  id: string;
  viewer: string;
  name: string;
  selected: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (
      !ref.current ||
      viewer === "guest" ||
      viewer === id ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    let timer: ReturnType<typeof setTimeout> | undefined,
      visible = false,
      counted = false;
    function update() {
      clearTimeout(timer);
      if (!visible || document.hidden || counted) return;
      timer = setTimeout(() => {
        if (document.hidden || getActorId() !== viewer) return;
        counted = true;
        void transact((s) => {
          const m = s.accounts[id];
          if (!m || isBlocked(viewer, id)) return s;
          const now = Date.now(),
            history = recentAppearances(m.appearances ?? [], now);
          if (!canCountAppearance(history, viewer, now)) return s;
          return {
            ...s,
            accounts: {
              ...s.accounts,
              [id]: { ...m, appearances: [...history, { viewer, at: now }] },
            },
          };
        }).catch(() => {});
      }, 1000);
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        update();
      },
      { threshold: [0, 0.5] },
    );
    observer.observe(ref.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [id, viewer]);
  return (
    <button ref={ref} type="button" aria-expanded={selected} onClick={onClick}>
      <span className="mb-circle" aria-hidden="true">
        {name
          .split(" ")
          .map((s) => s[0])
          .slice(0, 2)
          .join("")}
      </span>
      {name}
    </button>
  );
}
type RailEntry = {
  id: string;
  feature: Feature;
  bundle: PostRef[];
  served: number;
  last: number;
};
function eligible(
  state: Commercial,
  viewer: string,
  ids: Set<string>,
  area: string,
  country: string,
  now: number,
): RailEntry[] {
  return Object.entries(state.accounts)
    .flatMap(([id, member]) => {
      const feature = member.features?.at(-1),
        plan = member.membership
          ? effectivePlan(member.membership, now)
          : getActorPlan(id);
      if (
        !feature ||
        isBlocked(viewer, id) ||
        !["Max", "Ultra"].includes(plan) ||
        feature.at + day <= now
      )
        return [];
      const bundle = (member.bundled ?? [feature.post])
        .filter(
          (p) =>
            ids.has(p.id) &&
            p.country === country &&
            (!area || p.area === area),
        )
        .slice(0, plan === "Ultra" ? 2 : 1);
      if (!bundle.length) return [];
      const history = recentAppearances(member.appearances ?? [], now);
      return [
        {
          id,
          feature,
          bundle,
          served: history.length,
          last: history.at(-1)?.at ?? 0,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.served - b.served || a.last - b.last || a.id.localeCompare(b.id),
    );
}
export function FeaturedMembers({
  area = "",
  country = "GH",
}: {
  area?: string;
  country?: string;
}) {
  const { state } = useCommercial(),
    actor = useActor(),
    posts = usePostOptions();
  const [opened, open] = useState("");
  const [clock, setClock] = useState(0);
  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const ranked = eligible(
    state,
    actor.id,
    new Set(posts.map((p) => p.id)),
    area,
    country,
    clock,
  );
  // Keep positions stable during observation and interaction. Changes of scope start a fresh ranking.
  const [order, setOrder] = useState<string[]>([]);
  const poolKey = JSON.stringify([
    actor.id,
    area,
    country,
    ranked.map((v) => v.id).sort(),
  ]);
  const rankedRef = useRef(ranked);
  rankedRef.current = ranked;
  useEffect(() => {
    setOrder(rankedRef.current.slice(0, 10).map((v) => v.id));
    open("");
  }, [poolKey]);
  const list = order.flatMap((id) => ranked.filter((v) => v.id === id)),
    current = list.find((v) => v.id === opened);
  if (!list.length) return null;
  return (
    <aside className="mb-placement">
      <h2>Featured members</h2>
      <small>Paid membership benefit · 24-hour discovery rotation</small>
      <div className="mb-circles">
        {list.map(({ id, feature }) => (
          <FeaturedCircle
            key={id}
            id={id}
            viewer={actor.id}
            name={feature.post.creator}
            selected={opened === id}
            onClick={() => {
              if (opened === id) {
                open("");
                return;
              }
              open(id);
              if (actor.id !== "guest" && actor.id !== id)
                void transact((s) => {
                  const m = s.accounts[id];
                  return m
                    ? {
                        ...s,
                        accounts: {
                          ...s.accounts,
                          [id]: { ...m, opens: (m.opens ?? 0) + 1 },
                        },
                      }
                    : s;
                }).catch(() => {});
            }}
          />
        ))}
      </div>
      {current && (
        <div className="mb-model">
          <strong>{current.feature.post.creator}</strong>
          <p>Eligible until {formatTime(current.feature.at + day)}.</p>
          {current.bundle.map((p) => (
            <p key={p.id}>
              <Link href={p.href}>{p.title}</Link>
            </p>
          ))}
        </div>
      )}
    </aside>
  );
}
