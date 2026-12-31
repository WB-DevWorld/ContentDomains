"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import type { Offering, Page } from "./contracts";
import { useFocusReturn } from "./focus-return";
import { safeMediaUrl } from "./mode";
import { formatPrice } from "./offer-price";
import { calm, callName, initialsOf, offerPlaces } from "./offer-words";
import { findServicePath } from "./page-paths";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Problem } from "./Shell";
import "./offer.css";

// Choosing what a post shows (M-220): one of the member's own products and services, or somebody else's
// service they recommend. The same rows and the same steps for both, in Studio and on the post.

export type ServiceChoice = { offeringId: string; paid: boolean };

export function ServicePicker({ value, known, onChange }: { value: ServiceChoice | null; /** The offering already read, so that it needs no second read. */ known?: Offering; onChange(value: ServiceChoice | null): void }) {
  const { session } = useSession();
  const me = session!.account.id;
  const [open, setOpen] = useState(!value);
  const { trigger, close } = useFocusReturn(setOpen);
  const [seen, setSeen] = useState<Offering | undefined>(known);
  const shown = seen?.id === value?.offeringId ? seen : undefined;
  const read = useResource<{ offering: Offering }>(value && !shown ? "/api/offerings/" + encodeURIComponent(value.offeringId) : null, me);
  const chosen = shown ?? (read.data?.offering.id === value?.offeringId ? read.data?.offering : undefined);
  const picked = useRef<HTMLButtonElement>(null);
  const landed = useRef(false);
  // A press on a row takes the list away: the focus goes on to the choice it made.
  useEffect(() => { if (landed.current && value) { landed.current = false; picked.current?.focus(); } }, [value]);
  function choose(offering: Offering) { landed.current = true; setSeen(offering); onChange({ offeringId: offering.id, paid: false }); setOpen(false); }
  if (value && !open) {
    if (!chosen) return read.error ? <div className="ct-pick"><Problem message={"The service you chose could not be opened. " + read.error} retry={read.reload} /><button type="button" className="ct-text-button" onClick={() => { onChange(null); setOpen(true); }}>Choose another</button></div> : <p className="ct-field-note" role="status">Opening your choice…</p>;
    const theirs = chosen.accountId !== me;
    const who = callName(chosen.owner);
    return <div className="ct-pick">
      <div className="ct-pick-chosen"><OfferRow offering={chosen} me={me} /></div>
      <div className="ct-pick-steps"><button ref={node => { trigger.current = node; picked.current = node; }} type="button" className="ct-text-button" onClick={() => setOpen(true)}>Change<span className="sf-sr"> what this post shows</span></button><button type="button" className="ct-text-button" onClick={() => { onChange(null); setOpen(true); }}>Remove<span className="sf-sr"> it from this post</span></button></div>
      {theirs && <>
        <label className="ct-check"><input type="checkbox" checked={value.paid} onChange={event => onChange({ ...value, paid: event.target.checked })} /><span>I am paid or given something to share this<small className="ct-field-note">People will see “Paid partnership”.</small></span></label>
        <p className="ct-field-note">Your post says that {who} offers this and that you {value.paid ? "share" : "recommend"} it. {who} is told, and can take it off again. Bookings and messages go to {who}.</p>
      </>}
    </div>;
  }
  return <Choices me={me} onChoose={choose} onBack={value ? close : undefined} />;
}

function Choices({ me, onChoose, onBack }: { me: string; onChoose(offering: Offering): void; onBack?: () => void }) {
  const fieldId = useId();
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState("");
  const own = useResource<Page<Offering>>("/api/offerings", me);
  useEffect(() => { const timer = setTimeout(() => setAsked(typed.trim()), 300); return () => clearTimeout(timer); }, [typed]);
  const look = asked.length > 1;
  const found = useResource<Page<Offering>>(look ? findServicePath(asked) : null, me);
  const mine = (own.data?.items ?? []).filter(item => item.status === "active");
  const others = look ? found.data?.items ?? [] : [];
  return <div className="ct-pick">
    {mine.length > 0 && <div role="group" aria-label="Your own"><h4>Your own</h4><ul>{mine.map(item => <li key={item.id}><button type="button" onClick={() => onChoose(item)}><OfferRow offering={item} me={me} /></button></li>)}</ul></div>}
    {own.error && <Problem message={own.error} retry={own.reload} />}
    <div role="group" aria-label="Somebody else’s">
      <label htmlFor={fieldId}><h4>Somebody else’s service</h4></label>
      <input id={fieldId} type="search" value={typed} maxLength={80} autoComplete="off" placeholder="Name of the person, business or service" onChange={event => setTyped(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); setAsked(typed.trim()); } }} />
      {others.length > 0 && <ul>{others.map(item => <li key={item.id}><button type="button" onClick={() => onChoose(item)}><OfferRow offering={item} me={me} /></button></li>)}</ul>}
      {found.error ? <Problem message={found.error} retry={found.reload} /> : <p className="ct-field-note" role="status">{!look ? "Recommend somebody whose work you like. Their name stays on it." : found.loading && !found.data ? "Looking…" : others.length ? <span className="sf-sr">{others.length} found</span> : "No service found for “" + asked + "”. Try the person’s name or @handle."}</p>}
    </div>
    <div className="ct-pick-steps">
      {onBack && <button type="button" className="ct-text-button" onClick={onBack}>Keep my choice</button>}
      <Link className="ct-text-link" href="/listings/">Add one of your own</Link>
    </div>
  </div>;
}

export function OfferRow({ offering, me }: { offering: Offering; me: string }) {
  const image = offering.media.find(item => item.kind === "image" && item.url);
  const photo = safeMediaUrl(image?.smallUrl ?? image?.url);
  const place = offerPlaces(offering)[0];
  return <span className="ct-pick-row">
    {photo ? <img src={photo} alt="" width={44} height={44} loading="lazy" decoding="async" /> : <span className="ct-offer-mark" aria-hidden="true">{initialsOf(offering.owner.displayName)}</span>}
    <span className="ct-offer-words"><strong>{calm(offering.name, [offering.owner.displayName])}</strong><span>{[offering.accountId === me ? (offering.kind === "product" ? "Your product" : "Your service") : "By " + offering.owner.displayName, place, offering.price && "from " + formatPrice(offering.price)].filter(Boolean).join(" · ")}</span></span>
    <Icon name="next" size={16} />
  </span>;
}
