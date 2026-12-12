"use client";
import { getAccount, getActorId, getActorPlan } from "../account/actor";
import { isBlocked } from "../account/follows";
import { hiddenObjectIds } from "../activity/activity-store";
import { EnquiryButton } from "../activity/EnquiryButton";
import { ReportButton } from "../activity/ReportButton";
import { atLeast } from "../matlao/policy";
import { readProfileListing } from "./storage";
import { useListingChanges } from "./useListings";
import { OfferingVideo } from "./OfferingVideo";
import "./listings.css";

export function MemberOffer({
  listingId,
  postSlug,
  postPath,
  attachment = false,
}: {
  listingId: string;
  postSlug?: string;
  postPath?: string;
  attachment?: boolean;
}) {
  const version = useListingChanges();
  const item = version ? readProfileListing(listingId) : null;
  if (
    !item?.active ||
    hiddenObjectIds("offer").includes(listingId) ||
    (attachment &&
      hiddenObjectIds("attachment").includes(postSlug + "/" + listingId)) ||
    isBlocked(item.ownerId, getActorId()) ||
    (item.kind === "service" && !atLeast(getActorPlan(item.ownerId), "Basic"))
  )
    return null;
  const owner = getAccount(item.ownerId);
  return (
    <article className="ml-offer">
      <img
        src={item.image}
        width={94}
        height={94}
        alt={
          item.example === "concept"
            ? "Concept reference for " + item.name
            : item.name
        }
      />
      <div>
        <small>
          {item.kind === "service" ? "Service" : "Product"} from {owner.name}
        </small>
        <h3>{item.name}</h3>
        <p>{item.description}</p>
        <small>
          {item.areas.join(" · ")} · {item.country}
          {item.example === "concept" ? " · Concept image" : ""}
        </small>
        {item.videoId && atLeast(getActorPlan(item.ownerId), "Pro") && (
          <OfferingVideo key={item.videoId} id={item.id} />
        )}
        {getActorId() !== item.ownerId && (
          <div className="ml-actions">
            <EnquiryButton
              postPath={postPath}
              offer={{
                id: item.id,
                title: item.name,
                providerId: item.ownerId,
                providerName: owner.name,
                kind: item.kind,
                locality: item.areas.join(", "),
                postSlug,
              }}
            />
            <ReportButton
              kind={attachment ? "attachment" : "offer"}
              targetId={attachment ? postSlug + "/" + item.id : item.id}
              label={item.name}
              ownerId={item.ownerId}
            />
          </div>
        )}
      </div>
    </article>
  );
}
