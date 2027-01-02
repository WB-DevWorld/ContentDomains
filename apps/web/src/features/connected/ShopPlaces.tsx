"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, errorText } from "./api";
import { SHOP_BAG_PATH } from "./page-paths";
import { useResource } from "./resource";
import { Loading, Problem } from "./Shell";
import { DeliveryFields } from "./ShopCheckout";
import type { Catalog } from "./shop-catalog";
import { withCurrency } from "./shop-currency";
import { ANOTHER_PLACE, NO_DETAILS, isServed, missingPart, placeDetails, placeWords, type DeliveryChoice, type DeliveryDetails, type MissingPart, type SavedPlace, type whereTo } from "./shop-delivery";

// M-243: the delivery addresses a member keeps. They stand in checkout's own form, so nothing here is a
// form of its own, and Enter saves the address instead of moving checkout on.

type Answer = { id: string; places: SavedPlace[] };
const PLACES = "/api/shop/places";
const wayOf = (kind: SavedPlace["kind"]) => ({ kind: kind === "station" ? "station" : "delivery", method: "delivery", code: "", title: "", description: "", price: 0 }) as DeliveryChoice;
const bodyOf = (kind: SavedPlace["kind"], details: DeliveryDetails, name: string, usual: boolean) =>
  ({ kind, name, usual, phone: details.phone, ...(kind === "station" ? { area: details.town, address: details.station } : { area: details.area, address: details.address }) });
const onEnter = (act: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement && event.target.type !== "checkbox") { event.preventDefault(); act(); }
};

function useAsk() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function ask<T>(job: () => Promise<T>, done: (result: T) => void) {
    if (busy) return;
    setBusy(true); setError("");
    try { done(await job()); } catch (problem) { setError(errorText(problem)); } finally { setBusy(false); }
  }
  return { busy, error, setError, ask };
}

function NameFields({ name, usual, setName, setUsual, wrong }: { name: string; usual: boolean; setName: (name: string) => void; setUsual: (usual: boolean) => void; wrong: boolean }) {
  return <>
    <label>Name for this address
      <input required name="place-name" value={name} maxLength={40} autoComplete="off" placeholder="Home" aria-invalid={wrong || undefined} aria-describedby={wrong ? "shp-place-name" : undefined} onChange={event => setName(event.target.value)} />
      {wrong && <small id="shp-place-name" className="shp-field-issue">Give it a name, such as Home or Work.</small>}
    </label>
    <label className="ct-check"><input type="checkbox" checked={usual} onChange={event => setUsual(event.target.checked)} /><span>This is my usual address. Fill it in next time.</span></label>
  </>;
}

/** Changes one saved address, or removes it after a second press. */
function PlaceEditor({ place, areas, csrfToken, saved, close }: { place: SavedPlace; areas: string[]; csrfToken: string; saved: (places: SavedPlace[]) => void; close: () => void }) {
  const [details, setDetails] = useState<DeliveryDetails>({ ...NO_DETAILS, ...placeDetails(place) });
  const [name, setName] = useState(place.name);
  const [usual, setUsual] = useState(place.usual);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { busy, error, ask } = useAsk();
  const box = useRef<HTMLDivElement>(null);
  const missing = missingPart(wayOf(place.kind), details, areas);
  useEffect(() => { box.current?.focus(); }, []);
  const finish = (answer: { places: SavedPlace[] }) => { saved(answer.places); close(); };
  function save() {
    setTried(true);
    const field = !name.trim() ? "place-name" : missing?.field;
    if (field) return box.current?.querySelector<HTMLElement>(`[name=${field}]`)?.focus();
    void ask(() => api<Answer>(`${PLACES}/${place.id}`, { method: "PUT", csrfToken, body: bodyOf(place.kind, details, name, usual) }), finish);
  }
  return <div ref={box} role="group" tabIndex={-1} aria-label={`Change ${place.name}`} className="shp-place-edit" onKeyDown={onEnter(save)}>
    <div className="ms-fields"><NameFields name={name} usual={usual} setName={setName} setUsual={setUsual} wrong={tried && !name.trim()} /></div>
    <DeliveryFields part="place" choice={wayOf(place.kind)} details={details} change={next => setDetails(current => ({ ...current, ...next }))} areas={areas} missing={tried ? missing : null} />
    <p className="ms-fine">Orders you have already placed keep their address.</p>
    {error && <p role="alert" className="shp-field-issue">{error}</p>}
    {removing ? <p className="shp-place-acts">Remove “{place.name}”?
      <button type="button" autoFocus disabled={busy} onClick={() => void ask(() => api<{ places: SavedPlace[] }>(`${PLACES}/${place.id}`, { method: "DELETE", csrfToken }), finish)}>{busy ? "Removing…" : "Yes, remove it"}</button>
      <button type="button" disabled={busy} onClick={() => setRemoving(false)}>Keep it</button></p>
      : <p className="shp-place-acts">
        <button type="button" className="ms-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button type="button" disabled={busy} onClick={() => setRemoving(true)}>Remove</button></p>}
  </div>;
}

/** Where this order goes, in full words. Nothing is marked until the member has chosen, now or as their usual address. */
export function PlacePicker({ where, editing, setEditing, picked, areas, missing, csrfToken, pick, saved }: { where: ReturnType<typeof whereTo>; /** The one being changed; the page holds it, so that checkout waits for it. */ editing: string; setEditing: (id: string) => void; /** "Another address" is chosen. */ picked: boolean; areas: string[]; missing: MissingPart | null; csrfToken: string; pick: (place: string) => void; saved: (places: SavedPlace[]) => void }) {
  useEffect(() => () => setEditing(""), [setEditing]);
  const change = useRef<HTMLButtonElement>(null);
  const station = where.list[0]?.kind === "station";
  const wrong = missing?.field === "place";
  const open = where.place && editing === where.place.id ? where.place : null;
  return <>
    <fieldset className="shp-choices" aria-describedby={wrong ? "shp-place" : undefined}>
      <legend>Where should it go?</legend>
      {where.list.map(place => { const served = isServed(place, areas); return <label key={place.id} data-closed={!served || undefined}>
        <input type="radio" name="place" value={place.id} disabled={!served} checked={where.place?.id === place.id} onChange={() => { setEditing(""); pick(place.id); }} />
        <span><span className="shp-choice-head"><strong>{place.name}</strong>{place.usual && <em>Usual</em>}</span><span>{placeWords(place)}</span><small>{station ? "The station calls" : "Courier calls"} {place.phone}</small>
          {!served && <small className="shp-closed">We don’t deliver to {place.area} any more.</small>}</span>
      </label>; })}
      <label><input type="radio" name="place" value={ANOTHER_PLACE} checked={picked} onChange={() => { setEditing(""); pick(ANOTHER_PLACE); }} />
        <span><strong>{station ? "Another town or station" : "Another address"}</strong></span></label>
      {wrong && <p id="shp-place" role="alert" className="shp-field-issue">{missing.text}</p>}
    </fieldset>
    {open ? <><PlaceEditor key={open.id} place={open} areas={areas} csrfToken={csrfToken} saved={saved} close={() => { setEditing(""); requestAnimationFrame(() => change.current?.focus()); }} />
      {missing?.field === "place-name" && <p role="alert" className="shp-field-issue">{missing.text}</p>}</>
      : where.place && <p className="shp-place-acts"><button ref={change} type="button" className="ms-linkish" onClick={() => setEditing(where.place!.id)}>Change or remove “{where.place.name}”</button></p>}
  </>;
}

/** Keeps the address just typed, only when the member asks for it. */
export function SavePlace({ choice, details, first, ready, notReady, csrfToken, saved }: { choice: DeliveryChoice; details: DeliveryDetails; /** Nothing saved for this way yet. */ first: boolean; ready: boolean; notReady: () => void; csrfToken: string; saved: (places: SavedPlace[], id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [usual, setUsual] = useState(false);
  const [tried, setTried] = useState(false);
  const { busy, error, ask } = useAsk();
  const box = useRef<HTMLDivElement>(null);
  const kind = choice.kind === "station" ? "station" : "address";
  useEffect(() => { if (open) box.current?.querySelector<HTMLElement>("[name=place-name]")?.focus(); }, [open]);
  function save() {
    setTried(true);
    if (!name.trim()) return box.current?.querySelector<HTMLElement>("[name=place-name]")?.focus();
    if (!ready) return notReady();
    void ask(() => api<Answer>(PLACES, { method: "POST", csrfToken, body: bodyOf(kind, details, name, usual) }), answer => saved(answer.places, answer.id));
  }
  if (!open) return <p className="shp-place-acts"><button type="button" className="ms-linkish" onClick={() => ready ? setOpen(true) : notReady()}>Save this {kind === "station" ? "station" : "address"} for next time</button></p>;
  return <div ref={box} role="group" aria-label="Save this address" className="shp-place-edit" onKeyDown={onEnter(save)}>
    <div className="ms-fields"><NameFields name={name} usual={usual} setName={setName} setUsual={setUsual} wrong={tried && !name.trim()} /></div>
    {first && <p className="ms-fine">Only this account sees it. The shop gets it with an order. Next time you choose from your saved addresses.</p>}
    {error && <p role="alert" className="shp-field-issue">{error}</p>}
    <p className="shp-place-acts"><button type="button" className="ms-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      <button type="button" disabled={busy} onClick={() => setOpen(false)}>Don’t save</button></p>
  </div>;
}

/** Under the orders: every saved address, to change or remove without an order. They came with the bag; the areas are read only when one is changed. */
export function PlaceManager({ places, csrfToken, saved }: { places: SavedPlace[]; csrfToken: string; saved: (places: SavedPlace[]) => void }) {
  const [editing, setEditing] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const shop = useResource<Catalog>(editing ? withCurrency(SHOP_BAG_PATH, "GHS") : null, "shop");
  const close = () => { setEditing(""); title.current?.focus(); };
  return <section aria-labelledby="shp-places-title" className="shp-places">
    <h2 id="shp-places-title" ref={title} tabIndex={-1}>Your saved addresses</h2>
    <ul>{places.map(place => <li key={place.id}>
      {editing !== place.id ? <div className="shp-chosen"><div><strong>{place.name}</strong><span>{placeWords(place)}</span><small>{place.phone}{place.usual ? " · Your usual address" : ""}</small></div>
        <button type="button" className="ms-linkish" aria-label={`Change or remove ${place.name}`} onClick={() => setEditing(place.id)}>Change</button></div>
        : shop.error ? <Problem message={shop.error} retry={shop.reload} /> : !shop.data ? <Loading text="Reading the delivery areas…" />
        : <PlaceEditor place={place} areas={shop.data.settings.deliveryAreas ?? []} csrfToken={csrfToken} saved={saved} close={close} />}
    </li>)}</ul>
  </section>;
}
