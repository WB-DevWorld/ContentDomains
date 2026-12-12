"use client";

import { useState } from "react";
import Link from "next/link";
import Icon from "../../components/Icon";
import { creatorInfo } from "../feed/PostMedia";

type Props = {
  owner: { id: string; name: string };
  profile: string;
  title: string;
  text: string;
  path: string;
  collection: string;
  collectionPath: string;
};

export default function FeedNote({
  owner,
  profile,
  title,
  text,
  path,
  collection,
  collectionPath,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const { handle } = creatorInfo(owner.id);
  // Accounts without an assigned handle use a display label. Links always use the account ID.
  const label =
    handle === "@creator"
      ? "@" + owner.name.toLowerCase().replace(/[^\p{L}\p{N}_]/gu, "")
      : handle;
  const caption = text.trim() || title;
  const characters = Array.from(caption);
  const long = characters.length > 170;
  const excerpt = characters.slice(0, 155).join("");
  return (
    <>
      <p className="sf-note-caption">
        <Link href={profile} className="sf-note-author">
          {label}
        </Link>{" "}
        {long && !expanded
          ? (excerpt.replace(/\s+\S*$/u, "").trimEnd() || excerpt) + "…"
          : caption}
        {long && (
          <>
            {" "}
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show less" : "More"}
            </button>
          </>
        )}
      </p>
      <div className="sf-note-links">
        <Link href={collectionPath}>
          <Icon name="collection" size={15} />
          {collection}
        </Link>
        <Link href={path} aria-label={"View post · " + title}>
          View post
        </Link>
      </div>
    </>
  );
}
