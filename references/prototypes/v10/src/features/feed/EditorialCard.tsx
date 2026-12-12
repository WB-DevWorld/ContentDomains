"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import "./editorial.css";
import FeedNote from "../local-posts/FeedNote";
import { NarrationPlayer } from "./NarrationPlayer";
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
        <Link
          className="sf-editorial-initial"
          href={portfolio}
          aria-label={"View " + account.name + "’s profile"}
        >
          {account.name
            .split(" ")
            .map((part) => part[0])
            .slice(0, 2)
            .join("")}
        </Link>
        <div className="sf-post-by">
          <Link href={portfolio}>{account.name}</Link>
          <div>
            <Icon name="pin" size={13} />
            <span>{account.area}, Ghana</span>
            <span aria-hidden="true">·</span>
            <Link href={path}>
              <time dateTime={new Date(work.reviewedAt).toISOString()}>
                {new Date(work.reviewedAt).toLocaleDateString("en-GH", {
                  day: "numeric",
                  month: "short",
                })}
              </time>
            </Link>
          </div>
        </div>
        <FollowButton maker={account.name} makerSlug={account.id} />
      </header>
      <Link
        className="sf-note-media"
        href={path}
        aria-label={"Open " + work.title}
      >
        {media.image && (
          <img
            loading="lazy"
            className="sf-editorial-image"
            src={media.image}
            alt={work.alt}
          />
        )}
      </Link>
      <div className="sf-note-body">
        {media.audio && (
          <NarrationPlayer
            key={media.audio}
            audio={media.audio}
            seconds={work.seconds}
            subject={work.title}
            transcript={work.transcript}
          />
        )}
        <SocialActions
          look={look}
          sharePath={path}
          onComments={() => setDiscussion(!discussion)}
        />
        <FeedNote
          owner={account}
          profile={portfolio}
          title={work.title}
          text={work.transcript}
          path={path}
          collection={account.collection}
          collectionPath={portfolio}
        />
        <small>AI-generated concept · Managed by Matlao</small>
        {discussion && <Discussion look={look} />}
      </div>
    </article>
  );
}
