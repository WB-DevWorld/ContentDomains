"use client";
import Link from "next/link";
import Icon from "../../components/Icon";
import {
  postOfferingLinks,
  readPostOfferings,
} from "../listings/post-offerings";
import { useListingChanges } from "../listings/useListings";
import { devicePostPath, type DevicePost } from "./post-store";

export default function PostOfferLinks({ post }: { post: DevicePost }) {
  const ready = useListingChanges();
  if (!ready) return null;
  const target = {
    id: post.id,
    ownerId: post.ownerId ?? "personal",
    category: post.category || "Hair",
    country: post.country,
    locality: post.locality,
    refuseAlternatives: post.refuseAlternatives,
  };
  const links = postOfferingLinks(
    readPostOfferings(target, {
      offer: post.attachedOffer,
      visible: !!post.deviceVisible,
      photo: post.mediaKind === "image",
    }),
  );
  if (!links.length) return null;
  return (
    <div className="mt-post-offerings">
      {links.map(({ label, hash }) => (
        <Link key={hash} href={devicePostPath(post) + hash}>
          <Icon name={hash === "#original-service" ? "bag" : "pin"} size={14} />
          {label}
        </Link>
      ))}
    </div>
  );
}
