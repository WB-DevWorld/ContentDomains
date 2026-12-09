"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Look } from "../../data/catalog";
import type { CuratedItem } from "../community/projection-model";
import {
  Discussion,
  FollowButton,
  SocialActions,
} from "../social/SocialActions";

export default function EditorialCard({ item }: { item: CuratedItem }) {
  const { account, work } = item;
  const [media, setMedia] = useState({ image: "", audio: "" });
  const [discussion, setDiscussion] = useState(false);
  useEffect(() => {
    const image = URL.createObjectURL(work.image),
      audio = URL.createObjectURL(work.audio);
    setMedia({ image, audio });
    return () => {
      URL.revokeObjectURL(image);
      URL.revokeObjectURL(audio);
    };
  }, [work.image, work.audio]);
  const portfolio = "/community/?account=" + encodeURIComponent(account.id);
  const path = portfolio + "&work=" + encodeURIComponent(work.briefId);
  const look: Look = {
    slug: "editorial:" + work.briefId,
    maker: account.name,
    makerSlug: account.id,
    title: work.title,
    category: account.focus,
    area: account.area,
    country: "Ghana",
    collection: account.collection,
    image: media.image,
    alt: work.alt,
    description: work.article,
  };
  return (
    <article
      className="sf-post sf-editorial-card"
      aria-label={work.title + " by " + account.name}
    >
      <header className="sf-post-head">
        <span className="sf-editorial-initial" aria-hidden="true">
          {account.name
            .split(" ")
            .map((part) => part[0])
            .slice(0, 2)
            .join("")}
        </span>
        <div className="sf-post-by">
          <Link href={portfolio}>{account.name}</Link>
          <small>Managed by Matlao · {account.area}, Ghana</small>
        </div>
        <FollowButton maker={account.name} makerSlug={account.id} />
      </header>
      <Link href={path}>
        {media.image && (
          <img
            loading="lazy"
            className="sf-editorial-image"
            src={media.image}
            alt={work.alt}
          />
        )}
      </Link>
      {media.audio && (
        <div className="sf-editorial-voice">
          <audio
            aria-label="Listen to the explanation"
            src={media.audio}
            controls
            preload="none"
          />
          <details>
            <summary>Read the narration</summary>
            <p>{work.transcript}</p>
          </details>
        </div>
      )}
      <SocialActions
        look={look}
        sharePath={path}
        onComments={() => setDiscussion(!discussion)}
      />
      {discussion && <Discussion look={look} />}
      <p className="sf-caption">
        <Link href={path}>
          <strong>{work.title}</strong>
        </Link>{" "}
        · AI-generated hairstyle concept
      </p>
      <div className="sf-post-foot">
        <Link href={portfolio}>{account.collection}</Link>
        <Link href={path}>View post</Link>
      </div>
    </article>
  );
}
