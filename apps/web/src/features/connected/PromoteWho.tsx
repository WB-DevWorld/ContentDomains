"use client";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { PLACEMENTS, placementsOf, type PromoteChoices } from "./promote-plan";
import { BackLink, PlaceSearch, type Campaign, type Mine, type PostOptions } from "./promote-shared";
import { TargetingFields, daypartsOf, hoursOf } from "./SponsorSpots";
import { useSession } from "./session";

/** Who sees a promotion: asked before it is paid for, and again by "Change who sees it". */
export function WhoStep({ choices, change, mine, own, options, beneficiary, submit, busy = false }: { choices: PromoteChoices; change: (next: Partial<PromoteChoices>) => void; mine: Mine; own: boolean; options: PostOptions | null; beneficiary: string; submit: string; busy?: boolean }) {
  const [area, setArea] = useState(Boolean(choices.place));
  // Picking or changing the area replaces the control just used, so the focus follows it.
  const [moved, setMoved] = useState(false);
  const { countries } = mine.terms;
  const countryName = countries[choices.country] ?? choices.country;
  const changed = [choices.interests.length > 0, choices.dayparts.length > 0, choices.weekly !== 7, choices.countFor !== null, !choices.place && [...choices.placements].sort().join() !== "feed,search"].filter(Boolean).length;
  return <>
    <fieldset className="prm-options"><legend className="sf-sr">Audience</legend>
      <label className="prm-option"><input type="radio" name="prm-who" checked={!area} onChange={() => { setArea(false); change({ place: null }); }} /><span><strong>Everyone in {countryName}</strong><small>Reaches the most people</small></span></label>
      <label className="prm-option"><input type="radio" name="prm-who" checked={area} onChange={() => setArea(true)} /><span><strong>One town or area</strong><small>Only people looking at posts from there</small></span></label>
    </fieldset>
    {area && (choices.place ? <p className="prm-chosen"><span><strong>{choices.place.name}</strong></span><button type="button" className="ct-text-button" autoFocus={moved} onClick={() => { setMoved(true); change({ place: null }); }}>Change<span className="sf-sr"> area</span></button></p>
      : <PlaceSearch country={choices.country} countryName={countryName} focus={moved} onPick={place => { setMoved(true); change({ place }); }} />)}
    <details className="prm-details"><summary>More options{changed ? ` (${changed} changed)` : ""}</summary>
      {Object.keys(countries).length > 1 && <label className="ct-field">Country<select value={choices.country} onChange={event => change({ country: event.target.value, place: null })}>{Object.entries(countries).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>}
      <TargetingFields value={{ interests: choices.interests, dayparts: choices.dayparts }} onChange={next => change(next)} />
      {area ? <p className="ap-hint">A promotion for one area shows in Explore results, when people look at posts from there.</p>
        : <fieldset className="ct-field pr-chips"><legend>Where it shows</legend>
        <div>{PLACEMENTS.filter(([key]) => key !== "people" || own).map(([key, label]) => <label key={key} className="pr-chip"><input type="checkbox" checked={choices.placements.includes(key)} disabled={choices.placements.length === 1 && choices.placements[0] === key}
          onChange={() => change({ placements: choices.placements.includes(key) ? choices.placements.filter(item => item !== key) : [...choices.placements, key] })} /> {label}</label>)}</div>
      </fieldset>}
      <label className="ct-field">Show it to the same person<select value={choices.weekly} onChange={event => change({ weekly: Number(event.target.value) })}>{[7, 6, 5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n === 7 ? "Once a day at most" : `On ${n} ${n === 1 ? "day" : "days"} a week at most`}</option>)}</select></label>
      {Boolean(options?.beneficiaries.length) && <label className="ct-field">Count enquiries about<select value={beneficiary} onChange={event => change({ countFor: event.target.value })}>
        <option value="">Nothing</option>{options!.beneficiaries.map(b => <option key={b.offeringId} value={b.offeringId}>{b.offeringName} · {b.displayName}</option>)}</select>
        <small className="ap-hint">An enquiry about it counts as a result, and costs more than a view.</small></label>}
    </details>
    <button type="submit" className="ct-button prm-main" disabled={busy || area && !choices.place}>{submit}</button>
  </>;
}

/** "Change who sees it" (M-226): the same questions as before paying, for a promotion that is already paid. */
export function ChangeAudience({ campaign: c, mine, back, saved }: { campaign: Campaign; mine: Mine; back: () => void; saved: () => void }) {
  const { session } = useSession();
  const own = c.post.creator.id === session!.account.id;
  const [choices, setChoices] = useState<PromoteChoices>({
    postId: c.post.id, country: c.country, place: c.place, budget: "", countFor: null, interests: c.targeting.interests, dayparts: daypartsOf(c.targeting.hours), placements: c.targeting.placements, weekly: c.targeting.frequencyCap,
  });
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); }, []);
  async function save() {
    if (busy) return;
    setBusy(true); setIssue("");
    try {
      await api(`/api/promotions/${encodeURIComponent(c.id)}/audience`, { method: "PUT", csrfToken: session!.csrfToken, body: {
        country: choices.country, placeId: choices.place?.id ?? null, interests: choices.interests, hours: hoursOf(choices.dayparts), frequencyCap: choices.weekly, placements: placementsOf(choices.placements, own, Boolean(choices.place)),
      } });
      saved();
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="ct-page prm-page prm-narrow">
    <BackLink href="/promote/results/">Your promotions</BackLink>
    <header className="prm-head"><h1 ref={heading} tabIndex={-1}>Change who sees it</h1><p>{c.post.title}</p></header>
    <p className="prm-note prm-free">You pay nothing more. The post stays the same{c.delivery.impressions ? `, and the ${c.delivery.impressions.toLocaleString("en-GB")} ${c.delivery.impressions === 1 ? "view already counted stays" : "views already counted stay"}` : ""}.</p>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <WhoStep choices={choices} change={next => setChoices(current => ({ ...current, ...next }))} mine={mine} own={own} options={null} beneficiary="" submit={busy ? "Saving…" : "Save who sees it"} busy={busy} />
    </form>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    <button type="button" className="ct-text-button" disabled={busy} onClick={back}>Keep it as it is</button>
  </div>;
}
