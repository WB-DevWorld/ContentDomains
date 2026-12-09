"use client";

import Link from "next/link";
import "./detail.css";
import { useState } from "react";
import type { Look } from "@/data/catalog";
import type { AttachedServices, ServiceOffer } from "@/data/services";
import Icon from "@/components/Icon";

import { EnquiryButton } from "../activity/EnquiryButton";
import { ReportButton } from "../activity/ReportButton";
import { ThirdPartyServices } from "../listings/ThirdPartyServices";
import { useFollow } from "../social/social-store";

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return (
    [hours > 0 && `${hours} hr`, rest > 0 && `${rest} min`]
      .filter(Boolean)
      .join(" ") || "Ask maker"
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
    <article className={`ld-offer ${original ? "ld-original" : ""}`}>
      {original && <p className="ld-kicker">Original maker’s service</p>}
      <h3>{service.title}</h3>
      <Link href={`/maker/${service.makerSlug}/`} className="ld-makerlink">
        {service.maker}
      </Link>
      <p className="ld-offerloc">
        <Icon name="pin" size={14} />
        {offerLocation(service)}
      </p>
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
      <EnquiryButton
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
    </article>
  );
}

export default function Services({
  look,
  services,
}: {
  look: Look;
  services: AttachedServices;
}) {
  const [area, setArea] = useState("");
  const { blockedPeers } = useFollow();
  const original =
    services.original && !blockedPeers.includes(services.original.makerSlug)
      ? services.original
      : null;
  const alternatives = services.alternatives.filter(
    (o) => !blockedPeers.includes(o.makerSlug),
  );
  const target = {
    id: look.slug,
    ownerId: look.makerSlug,
    locality: look.area,
    country: "GH",
    category: look.category,
  };
  const areas = Array.from(
    new Set([
      ...(original ? [offerLocation(original)] : []),
      ...alternatives.map(offerLocation),
    ]),
  ).sort();
  const offers = alternatives.filter(
    (offer) => !area || area === offerLocation(offer),
  );
  if (!original && !alternatives.length) {
    return (
      <div className="ld-services">
        <ThirdPartyServices target={target} />
      </div>
    );
  }
  return (
    <div className="ld-services">
      {original && (
        <>
          <a className="ld-pinned-credit" href="#original-service">
            <Icon name="pin" size={15} />
            <span>
              Pinned · {original.maker}
              <small>
                {original.title} · {original.serviceArea}
              </small>
            </span>
          </a>
          <div id="original-service">
            <Offer look={look} service={original} original />
          </div>
        </>
      )}
      {alternatives.length > 0 && (
        <div className="ld-related">
          <div className="ld-filterhead">
            <h3>Other makers</h3>
            <label htmlFor="ld-area">Service area</label>
            <select
              id="ld-area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="">All listed areas</option>
              {areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </div>
          {offers.length ? (
            <ul className="ld-offerlist">
              {offers.map((offer) => (
                <li key={offer.id}>
                  <Offer look={look} service={offer} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="ld-empty" role="status">
              No other makers have a matching service in {area}.
            </p>
          )}
        </div>
      )}
      <ThirdPartyServices target={target} />
      <p className="ld-demo-note">
        Sample services and prices. Check availability with the maker.
      </p>
    </div>
  );
}
