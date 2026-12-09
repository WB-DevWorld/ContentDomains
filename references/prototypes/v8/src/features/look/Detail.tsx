"use client";

import ExampleArticle from "./ExampleArticle";
import { useServiceCount } from "./useServiceCount";
import RelatedWorks from "@/features/discovery/RelatedWorks";
import PostVoice from "@/features/feed/PostVoice";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import {
  PortfolioCollections,
  usePortfolio,
} from "../profile/PortfolioCollections";
import type { Look } from "@/data/catalog";
import type { AttachedServices } from "@/data/services";
import {
  Avatar,
  creatorInfo,
  postCaption,
  PostMedia,
} from "@/features/feed/PostMedia";
import {
  Discussion,
  FollowButton,
  SocialActions,
} from "@/features/social/SocialActions";
import Services from "./Services";
import { ProfileBio } from "../profile/ProfileBio";
import { useFollow } from "../social/social-store";
import { useHiddenPosts } from "../activity/useActivity";
import "./detail.css";

type PostTab = "comments" | "services";

function selectedTabForHash() {
  const hash = window.location.hash;
  return hash === "#services" || hash === "#original-service"
    ? "services"
    : "comments";
}

export function LookDetail({
  look,
  services,
}: {
  look: Look;
  services: AttachedServices;
}) {
  const { blockedPeers } = useFollow();
  const suppressed = useHiddenPosts();
  const [tab, setTab] = useState<PostTab>("comments");
  const panel = useRef<HTMLElement>(null);
  const maker = creatorInfo(look.makerSlug);
  const serviceCount = useServiceCount(look);
  const profileUrl = `/maker/${look.makerSlug}/`;
  const collectionUrl = `${profileUrl}#collection=${encodeURIComponent(look.collection)}`;

  useEffect(() => {
    let frame = 0;
    function readHash() {
      setTab(selectedTabForHash());
      const hash = window.location.hash;
      cancelAnimationFrame(frame);
      if (["#services", "#comments", "#original-service"].includes(hash)) {
        frame = requestAnimationFrame(() => {
          if (hash === "#original-service") {
            document
              .getElementById("original-service")
              ?.scrollIntoView({ block: "start" });
          } else {
            panel.current?.scrollIntoView({ block: "start" });
          }
        });
      }
    }
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => {
      window.removeEventListener("hashchange", readHash);
      cancelAnimationFrame(frame);
    };
  }, [look.slug]);

  function selectTab(next: PostTab, moveToPanel = false) {
    if (window.location.hash !== "#" + next) {
      window.history.pushState(window.history.state, "", "#" + next);
    }
    setTab(next);
    const control = document.getElementById("ld-tab-" + next);
    control?.focus({ preventScroll: true });
    if (moveToPanel) panel.current?.scrollIntoView({ block: "start" });
  }

  function switchWithKeys(event: KeyboardEvent<HTMLButtonElement>) {
    let next: PostTab;
    if (event.key === "Home") next = "comments";
    else if (event.key === "End") next = "services";
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight")
      next = tab === "comments" ? "services" : "comments";
    else return;
    event.preventDefault();
    selectTab(next);
  }

  if (blockedPeers.includes(look.makerSlug) || suppressed.includes(look.slug))
    return (
      <div className="ld-page">
        <h1>This post is unavailable.</h1>
        <Link href="/">Return to feed</Link>
      </div>
    );
  return (
    <div className="ld-page">
      <Link className="ld-back" href="/">
        <span aria-hidden="true">‹</span> Back to feed
      </Link>
      <div className="ld-post-layout">
        <article className="ld-post" aria-labelledby="ld-post-title">
          <header className="ld-author">
            <Link href={profileUrl} className="ld-author-link">
              <Avatar makerSlug={look.makerSlug} size={43} />
              <span>
                <strong>{look.maker}</strong>
                <small>
                  {[look.area, look.country].filter(Boolean).join(", ")}
                </small>
              </span>
            </Link>
            <FollowButton makerSlug={look.makerSlug} maker={look.maker} />
          </header>
          <PostMedia look={look} priority />
          <PostVoice slug={look.slug} includeTranscript />
          <div className="ld-post-body">
            <SocialActions
              look={look}
              onComments={() => selectTab("comments", true)}
            />
            <h1 id="ld-post-title">{look.title}</h1>
            <p className="ld-caption">
              <Link href={profileUrl}>
                {maker.handle.startsWith("@")
                  ? maker.handle
                  : "@" + maker.handle}
              </Link>{" "}
              {postCaption(look)}
            </p>
            <div className="ld-post-destinations">
              <Link href={collectionUrl} className="ld-collection-link">
                <Icon name="collection" size={16} />
                {look.collection}
              </Link>
              {serviceCount > 0 && (
                <button
                  type="button"
                  className="ld-services-link"
                  onClick={() => selectTab("services", true)}
                >
                  <Icon name="pin" size={16} />
                  {serviceCount === 1 ? "View service" : "View services"}
                </button>
              )}
            </div>
            <ExampleArticle slug={look.slug} />
            <details className="ld-post-notes">
              <summary>Post details</summary>
              <Link
                className="ld-collection-link"
                href={"/promote/?post=" + look.slug}
              >
                Promote this post
              </Link>
              <p>{look.description}</p>
              <dl>
                <div>
                  <dt>Style</dt>
                  <dd>{look.category}</dd>
                </div>
                <div>
                  <dt>Location of the work</dt>
                  <dd>
                    {look.area}, {look.country}
                  </dd>
                </div>
              </dl>
            </details>
          </div>
        </article>
        <section
          className="ld-panel"
          aria-label="Post conversation and services"
          ref={panel}
        >
          <div className="ld-tabs" role="tablist" aria-label="Post activity">
            {(["comments", "services"] as const).map((t) => (
              <button
                key={t}
                id={"ld-tab-" + t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                aria-controls={t}
                tabIndex={t === tab ? 0 : -1}
                onClick={() => selectTab(t)}
                onKeyDown={switchWithKeys}
              >
                {t === "comments" ? "Comments" : "Services"}
                {t === "services" && (
                  <span aria-label={serviceCount + " attached"}>
                    {serviceCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div
            className="ld-pane"
            id="comments"
            role="tabpanel"
            tabIndex={0}
            aria-labelledby="ld-tab-comments"
            hidden={tab !== "comments"}
          >
            <Discussion look={look} />
          </div>
          <div
            className="ld-pane"
            id="services"
            role="tabpanel"
            tabIndex={0}
            aria-labelledby="ld-tab-services"
            hidden={tab !== "services"}
          >
            <Services look={look} services={services} />
          </div>
        </section>
      </div>
      <RelatedWorks look={look} />
    </div>
  );
}

export function MakerProfile({ portfolio }: { portfolio: Look[] }) {
  const first = portfolio[0];
  const maker = creatorInfo(first.makerSlug);
  const combined = usePortfolio(first.makerSlug);
  const items = [...combined.groups.values()].flat();
  const areas = [...new Set(items.map((item) => item.area).filter(Boolean))];
  if (combined.blocked)
    return (
      <div className="ld-page">
        <h1>This profile is unavailable.</h1>
        <Link href="/">Return to feed</Link>
      </div>
    );
  return (
    <div className="ld-page ld-profile">
      <Link className="ld-back" href="/">
        <span aria-hidden="true">‹</span> Back to feed
      </Link>
      <header className="ld-profile-head">
        <div className="ld-portrait">
          <Avatar makerSlug={first.makerSlug} size={112} />
        </div>
        <div className="ld-profile-about">
          <div className="ld-profile-top">
            <div>
              <h1>{first.maker}</h1>
              <p className="ld-handle">
                {maker.handle.startsWith("@")
                  ? maker.handle
                  : "@" + maker.handle}
              </p>
            </div>
            <FollowButton makerSlug={first.makerSlug} maker={first.maker} />
          </div>
          <p className="ld-counts">
            <span>
              <strong>{combined.groups.size}</strong>{" "}
              {combined.groups.size === 1 ? "collection" : "collections"}
            </span>
            <span>
              <strong>{items.length}</strong>{" "}
              {items.length === 1 ? "post" : "posts"}
            </span>
          </p>
          <ProfileBio ownerId={first.makerSlug} fallback={maker.bio} />
          <div className="ld-profile-actions">
            <p className="ld-geo">
              <Icon name="pin" size={16} />
              {areas.length
                ? "Work from " + areas.join(" · ")
                : "No public work available"}
            </p>
            <Link
              className="ld-collection-link"
              href={"/listings/?profile=" + first.makerSlug}
            >
              <Icon name="bag" size={16} />
              Products and services
            </Link>
          </div>
        </div>
      </header>
      <PortfolioCollections portfolio={combined} owner={first.makerSlug} />
    </div>
  );
}
