"use client";

import Link from "next/link";
import "./detail.css";
import { useEffect, useId, useRef, useState } from "react";
import type { Look } from "@/data/catalog";
import type { AttachedServices, ServiceOffer } from "@/data/services";
import Icon from "@/components/Icon";
import { Avatar } from "../feed/PostMedia";

import { EnquiryButton } from "../activity/EnquiryButton";
import { hiddenObjectIds } from "../activity/activity-store";
import { ReportButton } from "../activity/ReportButton";
import { ThirdPartyServices } from "../listings/ThirdPartyServices";
import { useFollow } from "../social/social-store";
import {
  readPostOfferings,
  type DeviceOfferSource,
} from "../listings/post-offerings";
import { useListingChanges } from "../listings/useListings";
import { MemberOffer } from "../listings/MemberOffer";
import {
  approvedServiceAreas,
  coversDesiredArea,
  serviceCountryCode,
} from "./service-area";

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return (
    [hours > 0 && `${hours} hr`, rest > 0 && `${rest} min`]
      .filter(Boolean)
      .join(" ") || "Ask provider"
  );
}

function offerLocation(service: ServiceOffer) {
  return [service.serviceArea, service.country].filter(Boolean).join(", ");
}

function Offer({
  look,
  service,
  original,
}: {
  look: Look;
  service: ServiceOffer;
  original?: boolean;
}) {
  return (
    <article
      className={`ld-offer ${original ? "ld-original" : ""}`}
      aria-label={"Service from " + service.maker}
    >
      <Link href={`/maker/${service.makerSlug}/`} className="ld-makerlink">
        <Avatar makerSlug={service.makerSlug} size={40} />
        <span>
          <strong>{service.maker}</strong>
          <span className="ld-offerloc">
            <Icon name="pin" size={13} />
            {offerLocation(service)}
          </span>
        </span>
      </Link>
      <h3>{service.title}</h3>
      <dl className="ld-facts">
        <div>
          <dt>From</dt>
          <dd>
            {new Intl.NumberFormat("en-GH", {
              style: "currency",
              currency: service.currency,
              minimumFractionDigits: 0,
              maximumFractionDigits: 2,
            }).format(service.price)}
          </dd>
        </div>
        <div>
          <dt>Approx. time</dt>
          <dd>{duration(service.durationMinutes)}</dd>
        </div>
      </dl>
      <div className="ld-offer-actions">
        <EnquiryButton
          postPath={"/look/" + encodeURIComponent(look.slug) + "/"}
          offer={{
            id: service.id,
            title: service.title,
            providerId: service.makerSlug,
            providerName: service.maker,
            kind: "service",
            locality: offerLocation(service),
            postSlug: look.slug,
            priceLabel: "From " + service.currency + " " + service.price,
          }}
        />
        <ReportButton
          kind={original ? "offer" : "attachment"}
          targetId={original ? service.id : look.slug + "/" + service.id}
          label={service.title}
          ownerId={service.makerSlug}
        />
      </div>
    </article>
  );
}

export default function Services({
  look,
  services,
  device,
}: {
  look: Look;
  services: AttachedServices;
  device?: DeviceOfferSource & {
    id: string;
    path: string;
    refuse?: boolean;
  };
}) {
  const [areaId, setAreaId] = useState("");
  const ready = useListingChanges();
  const selectId = useId();
  const { blockedPeers } = useFollow();
  const hiddenOffers = new Set(ready ? hiddenObjectIds("offer") : []);
  const hiddenAttachments = new Set(ready ? hiddenObjectIds("attachment") : []);
  const original =
    services.original &&
    !hiddenOffers.has(services.original.id) &&
    !blockedPeers.includes(services.original.makerSlug)
      ? services.original
      : null;
  const target = {
    id: device?.id ?? look.slug,
    ownerId: look.makerSlug,
    locality: look.area,
    country: serviceCountryCode(look.country),
    category: look.category,
    refuseAlternatives: device?.refuse,
  };
  const postPath =
    device?.path ?? "/look/" + encodeURIComponent(look.slug) + "/";
  const alternatives = services.alternatives.filter(
    (o) =>
      !blockedPeers.includes(o.makerSlug) &&
      !hiddenOffers.has(o.id) &&
      !hiddenAttachments.has(target.id + "/" + o.id),
  );
  const { attached, owned, legacy } = ready
    ? readPostOfferings(target, device)
    : { attached: [], owned: null, legacy: null };
  const creator = original
    ? {
        name: original.title,
        country: original.country,
        areas: [original.serviceArea],
        kind: "service",
      }
    : (owned ??
      (legacy
        ? {
            name: legacy.name,
            country: legacy.country ?? look.country,
            areas: [legacy.locality],
            kind: legacy.kind,
          }
        : null));
  const originalRef = useRef<HTMLDivElement>(null);
  const focusedOriginal = useRef(false);
  useEffect(() => {
    if (
      device &&
      !focusedOriginal.current &&
      location.hash === "#original-service" &&
      originalRef.current
    ) {
      originalRef.current.scrollIntoView({ block: "nearest" });
      focusedOriginal.current = true;
    }
  }, [device, creator]);
  const options = approvedServiceAreas(
    [
      look.country,
      ...attached.map((s) => s.country),
      ...alternatives.map((s) => s.country),
    ],
    Boolean(ready),
  );
  const desired = options.find((o) => o.id === areaId);
  const matches = alternatives.filter((s) =>
    coversDesiredArea(s.country, [s.serviceArea], desired),
  );
  const memberMatches = attached.filter((s) =>
    coversDesiredArea(s.country, s.areas, desired),
  );
  const outside =
    creator &&
    desired &&
    creator.kind === "service" &&
    !coversDesiredArea(creator.country, creator.areas, desired);
  return (
    <div className="ld-services">
      <div className="ld-filterhead">
        <label htmlFor={selectId}>Desired service area</label>
        <div className="ld-area-select">
          <select
            id={selectId}
            value={desired?.id ?? ""}
            onChange={(e) => setAreaId(e.target.value)}
          >
            <option value="">All service areas</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <Icon name="down" size={18} />
        </div>
      </div>
      {creator && (
        <>
          <a className="ld-pinned-credit" href="#original-service">
            <svg
              aria-hidden="true"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.7"
            >
              <path d="m14 3 7 7-3 1-4 4-.5 4L5 10.5l4-.5 4-4 1-3ZM9 15l-6 6" />
            </svg>
            <span>
              Pinned · Posted by {look.maker}
              <small>
                {creator.name} · {creator.areas.join(", ")}
              </small>
              {outside && (
                <small>Outside your selected area · {desired!.label}</small>
              )}
            </span>
          </a>
          <div ref={originalRef} id="original-service">
            {original && <Offer look={look} service={original} original />}
            {owned && (
              <MemberOffer
                postPath={postPath}
                listingId={owned.id}
                postSlug={target.id}
              />
            )}
            {legacy && (
              <p className="mn-pill">
                {legacy.kind === "product" ? "Product" : "Service"} from{" "}
                {look.maker} · {legacy.name} · {legacy.locality}
              </p>
            )}
          </div>
        </>
      )}
      {matches.length + memberMatches.length > 0 ? (
        <div className="ld-alternative-offers">
          <h3>
            {desired
              ? "Other providers in " + desired.label
              : "Other providers"}
          </h3>
          <p className="ld-alternative-intro">
            These providers offer a similar service. Ask to see their own work.
          </p>
          <ul className="ld-offerlist">
            {matches.map((service) => (
              <li key={service.id}>
                <Offer look={look} service={service} />
              </li>
            ))}
            {memberMatches.map((s) => (
              <li key={s.id}>
                <MemberOffer
                  postPath={postPath}
                  listingId={s.id}
                  postSlug={target.id}
                  attachment
                />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="ld-empty" role="status">
          {desired ? (
            <>
              No other providers on this look list {desired.label} as a service
              area.{" "}
              <button
                className="ld-link-button"
                type="button"
                onClick={() => setAreaId("")}
              >
                Show all service areas
              </button>
            </>
          ) : (
            "No other providers have attached a service to this look yet."
          )}
        </div>
      )}
      <ThirdPartyServices target={target} postPath={postPath} />
      {services.original || services.alternatives.length ? (
        <p className="ld-demo-note">
          Sample services and prices. Check availability with the provider.
        </p>
      ) : null}
    </div>
  );
}
