"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, type KeyboardEvent } from "react";
import { useDataSaver } from "./data-saver";
import { useResource } from "./resource";
import { Problem } from "./Shell";
import "./rankings.css";
import { ScrollRow } from "../../components/ScrollRow";

// Published rankings (M-034, M-037), redesigned in M-096: the page opens on a ranked
// list straight away, groups switch with tabs, and every place shows a picture. Positions
// and evidence come from the ranking's sources; Matlao computes none of them. Pictures are
// borrowed from public posts that name the style (apps/api/src/admin/ranking-images.ts).
type Audience = "female" | "male" | "everyone";
type Summary = { id: string; domainId: string; topic: string; audience: Audience; countryCode: string; year: number; method: string; publishedAt: string | null; entries: number; leaders?: string[] };
type Picture = { url: string; smallUrl?: string; width?: number; height?: number; postId: string; match?: "similar" };
type Entry = { position: number; styleName: string; evidence: string; postCount?: number; image?: Picture };
type Detail = Summary & { methodology: string; sources: { name: string; url?: string; retrievedOn: string; note?: string }[]; entries: Entry[] };

const AUDIENCE: Record<Audience, string> = { female: "Women’s", male: "Men’s", everyone: "Everyone’s" };
const AUDIENCE_SHORT: Record<Audience, string> = { female: "Women", male: "Men", everyone: "Everyone" };
const countryName = (code: string) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; } };
const isTest = (list: Pick<Summary, "topic">) => /test data/i.test(list.topic);
const topicName = (list: Pick<Summary, "topic">) => { const name = list.topic.replace(/\s*\(test data\)\s*/i, "").trim() || "hairstyles"; return name.charAt(0).toLowerCase() + name.slice(1); };
const listTitle = (list: Summary) => `${AUDIENCE[list.audience]} ${topicName(list)} in ${countryName(list.countryCode)}`;
const tabLabel = (list: Summary, showYear: boolean) => `${AUDIENCE_SHORT[list.audience]} · ${countryName(list.countryCode)}${showYear ? " " + list.year : ""}`;
const exploreHref = (styleName: string) => "/explore/?q=" + encodeURIComponent(styleName.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim());
const initials = (name: string) => name.replace(/\([^)]*\)/g, " ").split(/[\s-]+/).filter(word => /^[\p{L}\p{N}]/u.test(word)).slice(0, 2).map(word => word[0]).join("").toUpperCase();
const date = (value: string | null) => value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const METHOD: Record<string, string> = { external: "Search trends, surveys and similar sources", matlao_activity: "Matlao activity" };

export default function PublicRankings() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const country = (params.get("country") ?? "").toUpperCase();
  const year = params.get("year") ?? "";
  const lists = useResource<{ items: Summary[] }>("/api/rankings");
  const all = useMemo(() => lists.data?.items ?? [], [lists.data]);
  const countries = useMemo(() => [...new Set(all.map(list => list.countryCode))].sort((a, b) => countryName(a).localeCompare(countryName(b))), [all]);
  const years = useMemo(() => [...new Set(all.map(list => list.year))].sort((a, b) => b - a), [all]);
  const shown = all.filter(list => (!country || list.countryCode === country) && (!year || String(list.year) === year));
  const requested = params.get("list") ?? params.get("id") ?? "";
  const selected = shown.find(list => list.id === requested) ?? (requested && !lists.data ? null : shown[0] ?? null);
  const showYear = new Set(shown.map(list => list.year)).size > 1;

  const go = (next: Record<string, string>) => {
    const query = new URLSearchParams({ country, year, list: selected?.id ?? "", ...next });
    for (const [key, value] of [...query.entries()]) if (!value) query.delete(key);
    router.replace(pathname + (query.size ? "?" + query.toString() : ""), { scroll: false });
  };

  return <div className="rk-page">
    <header className="rk-hero">
      <div>
        <span className="rk-eyebrow">Rankings</span>
        <h1>What everyone’s wearing</h1>
        <p>The most popular styles by country and year, from search trends, surveys and similar sources. Every place shows its evidence.</p>
      </div>
      {all.length > 0 && <div className="rk-selects">
        {countries.length > 1 && <label><span>Country</span><select value={country} onChange={event => go({ country: event.target.value, list: "" })}><option value="">All countries</option>{countries.map(code => <option key={code} value={code}>{countryName(code)}</option>)}</select></label>}
        {years.length > 1 && <label><span>Year</span><select value={year} onChange={event => go({ year: event.target.value, list: "" })}><option value="">All years</option>{years.map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
      </div>}
    </header>

    {lists.error ? <Problem message={lists.error} retry={lists.reload} />
      : !lists.data ? <><div className="rk-tabs-wrap"><div className="rk-tabs rk-tabs-loading" aria-hidden="true"><span /><span /><span /></div></div><RankingSkeleton /></>
      : !all.length ? <div className="rk-empty"><h2>No rankings yet</h2><p>When a ranking is published it appears here, with the evidence for every place.</p><Link className="ct-button" href="/explore/">Explore styles</Link></div>
      : <>
        {shown.length ? <RankingTabs lists={shown} selectedId={selected?.id ?? ""} showYear={showYear} onSelect={id => go({ list: id })} />
          : <div className="rk-empty rk-empty-inline"><p>No ranking matches {[country && countryName(country), year].filter(Boolean).join(", ")}.</p><button type="button" className="ct-button ct-button-soft" onClick={() => go({ country: "", year: "", list: "" })}>Show all rankings</button></div>}
        {selected && <section id="rk-panel" role="tabpanel" aria-labelledby={"rk-tab-" + selected.id} className="rk-panel"><RankingDetail key={selected.id} summary={selected} /></section>}
        {requested && lists.data && !all.some(list => list.id === requested) && <p className="rk-note" role="status">That ranking is no longer published, so the latest one is shown instead.</p>}
        {selected && all.length > 1 && <MoreRankings lists={all.filter(list => list.id !== selected.id)} onOpen={id => { go({ country: "", year: "", list: id }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />}
      </>}
  </div>;
}

function RankingTabs({ lists, selectedId, showYear, onSelect }: { lists: Summary[]; selectedId: string; showYear: boolean; onSelect: (id: string) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const target = event.key === "Home" ? 0 : event.key === "End" ? lists.length - 1 : step ? (index + step + lists.length) % lists.length : -1;
    if (target < 0) return;
    event.preventDefault();
    refs.current[target]?.focus();
    onSelect(lists[target].id);
  };
  return <div className="rk-tabs-wrap">
    <ScrollRow viewportClassName="rk-tabs" role="tablist" aria-label="Choose a ranking" itemsLabel="rankings">
      {lists.map((list, index) => {
        const active = list.id === selectedId;
        return <button key={list.id} ref={element => { refs.current[index] = element; }} id={"rk-tab-" + list.id} type="button" role="tab" aria-selected={active} aria-controls="rk-panel" tabIndex={active ? 0 : -1}
          className={"rk-tab" + (active ? " is-active" : "")} onClick={() => onSelect(list.id)} onKeyDown={event => onKey(event, index)}>
          <span className="rk-tab-code" aria-hidden="true">{list.countryCode}</span>{tabLabel(list, showYear)}
        </button>;
      })}
    </ScrollRow>
  </div>;
}

function RankingDetail({ summary }: { summary: Summary }) {
  const result = useResource<{ list: Detail }>("/api/rankings/" + encodeURIComponent(summary.id));
  const dataSaver = useDataSaver();
  if (result.error) return /not found/i.test(result.error) ? <div className="rk-empty rk-empty-inline"><p>This ranking is no longer published.</p></div> : <Problem message={result.error} retry={result.reload} />;
  const list = result.data?.list;
  if (!list) return <RankingSkeleton />;
  const podium = list.entries.slice(0, 3);
  const rest = list.entries.slice(3);
  return <>
    <div className="rk-list-head">
      <div>
        <h2>{listTitle(list)} <span className="rk-year">{list.year}</span></h2>
        <p className="rk-meta">
          <span>{list.entries.length} {list.entries.length === 1 ? "place" : "places"}</span>
          {list.publishedAt && <span>Published {date(list.publishedAt)}</span>}
          <span>{METHOD[list.method] ?? "Published sources"}</span>
          {isTest(list) && <span className="rk-badge" title="Invented for staging tests, not real research">Test data</span>}
        </p>
      </div>
      <a className="rk-method-link" href="#rk-method">How it was ranked</a>
    </div>
    {podium.length > 0 && <ol className="rk-podium" aria-label="Top places">
      {podium.map(entry => <li key={entry.position} className={"rk-top rk-top-" + entry.position}>
        <Link href={exploreHref(entry.styleName)} className="rk-top-link">
          <Thumb entry={entry} size={dataSaver || entry.position > 1 ? "small" : "full"} />
          <span className="rk-top-shade" aria-hidden="true" />
          <span className="rk-medal" aria-label={`Number ${entry.position}`}>{entry.position}</span>
          <span className="rk-top-body">
            <strong>{entry.styleName}</strong>
            <small>{entry.evidence}</small>
            <PostCount entry={entry} />
          </span>
        </Link>
      </li>)}
    </ol>}
    {rest.length > 0 && <ol className="rk-rows" start={4} aria-label="More places">
      {rest.map(entry => <li key={entry.position}>
        <Link href={exploreHref(entry.styleName)} className="rk-row">
          <span className="rk-pos" aria-label={`Number ${entry.position}`}>{entry.position}</span>
          <span className="rk-row-thumb"><Thumb entry={entry} size="small" compact /></span>
          <span className="rk-row-body"><strong>{entry.styleName}</strong><small>{entry.evidence}</small></span>
          <span className="rk-row-side"><PostCount entry={entry} /><span className="rk-chevron" aria-hidden="true">›</span></span>
        </Link>
      </li>)}
    </ol>}
    <details className="rk-method" id="rk-method">
      <summary>How this ranking was made</summary>
      <p>{list.methodology}</p>
      <h3>Sources</h3>
      <ul>{list.sources.map(source => <li key={source.name + source.retrievedOn}>{source.url ? <a className="ct-text-link" href={source.url} rel="noopener noreferrer nofollow" target="_blank">{source.name}</a> : source.name}, read {source.retrievedOn}{source.note ? `. ${source.note}` : ""}</li>)}</ul>
      <p className="rk-fine">Pictures come from public Matlao posts that name the style. Where no post names it yet, a closely related style is shown and marked “Similar look”. Pictures illustrate the style; they are not the source’s data.</p>
    </details>
  </>;
}

function Thumb({ entry, size, compact = false }: { entry: Entry; size: "small" | "full"; compact?: boolean }) {
  if (!entry.image) return <span className={"rk-tile rk-tone-" + (entry.position % 5)} aria-hidden="true"><span>{initials(entry.styleName)}</span></span>;
  const src = size === "small" ? entry.image.smallUrl ?? entry.image.url : entry.image.url;
  const similar = entry.image.match === "similar";
  return <>
    <img className="rk-img" src={src} alt={similar ? `A look similar to ${entry.styleName}, from a Matlao post` : `${entry.styleName}, from a Matlao post`}
      loading={entry.position <= 3 ? "eager" : "lazy"} fetchPriority={entry.position === 1 ? "high" : undefined} decoding={entry.position === 1 ? "sync" : "async"} />
    {similar && <span className="rk-similar" aria-hidden="true">{compact ? "Similar" : "Similar look"}</span>}
  </>;
}

function PostCount({ entry }: { entry: Entry }) {
  const count = entry.postCount ?? 0;
  return <span className={"rk-count" + (count ? "" : " is-empty")}>{count ? `${count} ${count === 1 ? "post" : "posts"}` : "See looks"}</span>;
}

function MoreRankings({ lists, onOpen }: { lists: Summary[]; onOpen: (id: string) => void }) {
  return <section className="rk-more" aria-labelledby="rk-more-title">
    <h2 id="rk-more-title">More rankings</h2>
    <div className="rk-more-grid">
      {lists.slice(0, 6).map(list => <button key={list.id} type="button" className="rk-more-card" onClick={() => onOpen(list.id)}>
        <span className="rk-more-top"><span className="rk-tab-code" aria-hidden="true">{list.countryCode}</span><span>{list.year}</span>{isTest(list) && <span className="rk-badge">Test data</span>}</span>
        <strong>{listTitle(list)}</strong>
        {list.leaders?.length ? <ol>{list.leaders.map((name, index) => <li key={name}><span aria-hidden="true">{index + 1}</span>{name}</li>)}</ol> : null}
        <span className="rk-more-cta">See all {list.entries} <span aria-hidden="true">→</span></span>
      </button>)}
    </div>
  </section>;
}

function RankingSkeleton() {
  return <div className="rk-skeleton" role="status" aria-label="Opening the ranking…">
    <div className="rk-skel-line" style={{ width: "46%" }} />
    <div className="rk-podium" aria-hidden="true"><div className="rk-top rk-top-1 rk-skel" /><div className="rk-top rk-top-2 rk-skel" /><div className="rk-top rk-top-3 rk-skel" /></div>
    {[0, 1, 2].map(index => <div key={index} className="rk-skel-row" aria-hidden="true" />)}
  </div>;
}
