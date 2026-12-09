"use client";

import ExampleArticle from "./ExampleArticle";
import { useServiceCount } from "./useServiceCount";
import RelatedWorks from "@/features/discovery/RelatedWorks";
import PostVoice from "@/features/feed/PostVoice";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import Media from "@/components/Media";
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
            panel.current?.scrollIntoView({ block: "nearest" });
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
            <Link href={collectionUrl} className="ld-collection-link">
              <Icon name="collection" size={16} />
              {look.collection}
            </Link>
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
  const { blockedPeers } = useFollow();
  const suppressed = useHiddenPosts();
  const first = portfolio[0];
  const visible = portfolio.filter((l) => !suppressed.includes(l.slug));
  const maker = creatorInfo(first.makerSlug);
  const [selected, setSelected] = useState("");
  const collectionNames = Array.from(
    new Set(visible.map((look) => look.collection)),
  );
  const areas = Array.from(
    new Set(
      portfolio.map((look) =>
        [look.area, look.country].filter(Boolean).join(", "),
      ),
    ),
  );
  useEffect(() => {
    function readCollection() {
      const value = new URLSearchParams(window.location.hash.slice(1)).get(
        "collection",
      );
      setSelected(
        value && portfolio.some((look) => look.collection === value)
          ? value
          : "",
      );
    }
    readCollection();
    window.addEventListener("hashchange", readCollection);
    return () => window.removeEventListener("hashchange", readCollection);
  }, [portfolio]);
  const displayed = visible.filter((look) => look.collection === selected);
  if (blockedPeers.includes(first.makerSlug))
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
        <div className="ld-profile-top">
          <Avatar makerSlug={first.makerSlug} size={86} />
          <div>
            <p className="ld-handle">
              {maker.handle.startsWith("@") ? maker.handle : "@" + maker.handle}
            </p>
            <h1>{first.maker}</h1>
          </div>
          <FollowButton makerSlug={first.makerSlug} maker={first.maker} />
        </div>
        <ProfileBio ownerId={first.makerSlug} />
        <p className="ld-bio">{maker.bio}</p>
        <Link
          className="ld-collection-link"
          href={"/listings/?profile=" + first.makerSlug}
        >
          Products and services
        </Link>
        <p className="ld-geo">
          <Icon name="pin" size={16} />
          Work from {areas.join(" · ")}
        </p>
        <p className="ld-counts">
          <span>
            <strong>{collectionNames.length}</strong>{" "}
            {collectionNames.length === 1 ? "collection" : "collections"}
          </span>
          <span>
            <strong>{visible.length}</strong>{" "}
            {visible.length === 1 ? "post" : "posts"}
          </span>
        </p>
      </header>
      <section
        id="collections"
        className="ld-profile-collections"
        aria-labelledby="ld-collections-title"
      >
        {selected && (
          <a className="ld-back" href="#collections">
            <span aria-hidden="true">‹</span> All collections
          </a>
        )}
        <h2 id="ld-collections-title" aria-live="polite">
          {selected || "Collections"}
        </h2>
        <div className="ld-collections">
          {selected
            ? displayed.map((look) => (
                <Link
                  key={look.slug}
                  href={`/look/${look.slug}/`}
                  className="ld-tile"
                >
                  <div className="ld-tile-img">
                    <Media
                      src={look.image}
                      alt={look.alt}
                      sizes="(max-width:640px) 47vw, 258px"
                    />
                  </div>
                  <h3>{look.title}</h3>
                  <small>{look.category}</small>
                </Link>
              ))
            : collectionNames.map((name) => {
                const members = visible.filter(
                  (look) => look.collection === name,
                );
                return (
                  <a
                    className="ld-tile"
                    href={"#collection=" + encodeURIComponent(name)}
                    key={name}
                  >
                    <div className="ld-tile-img">
                      <Media
                        src={members[0].image}
                        alt=""
                        sizes="(max-width:640px) 47vw, 258px"
                      />
                      <span className="ld-tile-count">
                        <Icon name="collection" size={14} />
                        {members.length}
                      </span>
                    </div>
                    <h3>{name}</h3>
                    <small>
                      {members.length} {members.length === 1 ? "post" : "posts"}
                    </small>
                  </a>
                );
              })}
        </div>
      </section>
    </div>
  );
}
