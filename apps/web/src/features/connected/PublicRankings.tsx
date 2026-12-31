"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Icon from "../../components/Icon";
import { useDataSaver } from "./data-saver";
import { primeResource, useResource } from "./resource";
import { rankingListsPath, rankingPath } from "./page-paths";
import { Problem } from "./Shell";
import "./rankings.css";
import { RankingsRulesLine, SponsorBand } from "./ads";
import { ScrollRow } from "../../components/ScrollRow";
import { RankingCountryPicker, type CountryRow } from "./RankingCountryPicker";
import { countryName, groupByRegion, localeRegion, preferredCountry, pushRecent, regionOf, RANKINGS_COUNTRY_KEY, RANKINGS_RECENT_KEY, searchCountries } from "./ranking-countries";
import { QuickQuestion } from "./QuickQuestion";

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
const isTest = (list: Pick<Summary, "topic">) => /test data/i.test(list.topic);
const topicName = (list: Pick<Summary, "topic">) => { const name = list.topic.replace(/\s*\(test data\)\s*/i, "").trim() || "hairstyles"; return name.charAt(0).toLowerCase() + name.slice(1); };
const listTitle = (list: Summary) => `${AUDIENCE[list.audience]} ${topicName(list)} in ${countryName(list.countryCode)}`;
// Tabs only ever hold one country’s lists, so they name the audience, plus the topic and year when those differ.
const tabLabel = (list: Summary, showYear: boolean, showTopic: boolean) => `${AUDIENCE_SHORT[list.audience]}${showTopic ? " · " + topicName(list) : ""}${showYear ? " " + list.year : ""}`;
const exploreHref = (styleName: string) => "/explore/?q=" + encodeURIComponent(styleName.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim());
const initials = (name: string) => name.replace(/\([^)]*\)/g, " ").split(/[\s-]+/).filter(word => /^[\p{L}\p{N}]/u.test(word)).slice(0, 2).map(word => word[0]).join("").toUpperCase();
const date = (value: string | null) => value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
const METHOD: Record<string, string> = { external: "Search trends, surveys and similar sources", matlao_activity: "Matlao activity" };

export default function PublicRankings() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const countryParam = (params.get("country") ?? "").toUpperCase();
  const overview = countryParam === "ALL";
  const year = params.get("year") ?? "";
  const requested = params.get("list") ?? params.get("id") ?? "";
  const directory = useResource<{ countries: CountryRow[]; suggested: string | null }>("/api/rankings/countries");
  const countries = useMemo(() => directory.data?.countries ?? [], [directory.data]);

  // Hints only the browser knows, read after mount so the first render matches the server.
  const [hints, setHints] = useState<{ last: string | null; shopping: string | null; locale: string | null; recent: string[] } | null>(null);
  useEffect(() => {
    const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
    let recent: string[] = [];
    try { const parsed: unknown = JSON.parse(read(RANKINGS_RECENT_KEY) ?? "[]"); if (Array.isArray(parsed)) recent = parsed.filter((item): item is string => typeof item === "string"); } catch { /* preference only */ }
    setHints({ last: read(RANKINGS_COUNTRY_KEY), shopping: read("matlao:shopping-country"), locale: localeRegion(navigator.language), recent });
  }, []);

  // An old link may name a ranking but no country: learn its country from the ranking.
  const linked = useResource<{ list: Summary }>(requested && !countryParam ? "/api/rankings/" + encodeURIComponent(requested) : null);
  const linkedCountry = linked.data?.list.countryCode ?? "";
  const waitingForLink = Boolean(requested && !countryParam && !linked.data && !linked.error);
  const country = overview ? "" : countryParam || linkedCountry || (directory.data && hints && !waitingForLink
    ? preferredCountry(countries, [hints.last, hints.shopping, directory.data.suggested, hints.locale]) : "");

  // The lists come with one list's detail (M-111): the one the address names when the page
  // opened, else the first. Later tab changes keep this address, so the lists do not reload.
  const [opening] = useState(requested);
  const lists = useResource<{ items: Summary[]; opened?: Detail | null }>(country ? rankingListsPath(country, opening) : null, "public", {
    onLoad: data => { if (data.opened) primeResource(rankingPath(data.opened.id), { list: data.opened }); },
  });
  const all = useMemo(() => lists.data?.items ?? [], [lists.data]);
  const years = useMemo(() => [...new Set(all.map(list => list.year))].sort((a, b) => b - a), [all]);
  const shown = all.filter(list => !year || String(list.year) === year);
  const selected = shown.find(list => list.id === requested) ?? (requested && !lists.data ? null : shown[0] ?? null);
  const showYear = new Set(shown.map(list => list.year)).size > 1;
  const showTopic = new Set(shown.map(list => list.topic)).size > 1;

  const go = (next: Record<string, string>) => {
    const query = new URLSearchParams({ country: countryParam, year, list: selected?.id ?? "", ...next });
    for (const [key, value] of [...query.entries()]) if (!value) query.delete(key);
    router.replace(pathname + (query.size ? "?" + query.toString() : ""), { scroll: false });
  };
  const chooseCountry = (code: string) => {
    const recent = pushRecent(hints?.recent ?? [], code);
    try { localStorage.setItem(RANKINGS_COUNTRY_KEY, code); localStorage.setItem(RANKINGS_RECENT_KEY, JSON.stringify(recent)); } catch { /* preference only */ }
    setHints(current => current ? { ...current, last: code, recent } : current);
    go({ country: code, year: "", list: "" });
  };
  const openCountry = (code: string) => { chooseCountry(code); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const showAll = () => { go({ country: "all", year: "", list: "" }); window.scrollTo({ top: 0, behavior: "smooth" }); };

  return <div className="rk-page">
    <header className="rk-hero">
      <div>
        <span className="rk-eyebrow">Rankings</span>
        <h1>{overview ? "Rankings around the world" : "What everyone’s wearing"}</h1>
        <p>{overview ? `Published hairstyle rankings in ${countries.length} ${countries.length === 1 ? "country" : "countries"}. Choose one to see its lists.` : "The most popular styles by country and year, from search trends, surveys and similar sources. Every place shows its evidence."}</p>
      </div>
      {countries.length > 0 && <div className="rk-selects">
        {overview ? <button type="button" className="ct-button ct-button-soft" onClick={() => go({ country: "", year: "", list: "" })}>Back to my country</button>
          : <>
            {countries.length > 1 && <RankingCountryPicker countries={countries} value={country} recent={hints?.recent ?? []} onChoose={chooseCountry} onShowAll={showAll} />}
            {years.length > 1 && <label><span>Year</span><select value={year} onChange={event => go({ country, year: event.target.value, list: "" })}><option value="">All years</option>{years.map(value => <option key={value} value={value}>{value}</option>)}</select></label>}
          </>}
      </div>}
    </header>

    {directory.error ? <Problem message={directory.error} retry={directory.reload} />
      : directory.data && !countries.length ? <div className="rk-empty"><h2>Rankings open soon</h2><p>Each ranking will show where its evidence comes from. Until then, see what people are posting.</p><Link className="ct-button" href="/explore/">Explore styles</Link></div>
      : overview ? (directory.data ? <CountryOverview countries={countries} onOpen={openCountry} /> : <RankingSkeleton />)
      : lists.error ? <Problem message={lists.error} retry={lists.reload} />
      : !lists.data ? <><div className="rk-tabs-wrap"><div className="rk-tabs rk-tabs-loading" aria-hidden="true"><span /><span /><span /></div></div><RankingSkeleton /></>
      : <>
        {shown.length ? <RankingTabs lists={shown} selectedId={selected?.id ?? ""} showYear={showYear} showTopic={showTopic} onSelect={id => go({ country, list: id })} />
          : <div className="rk-empty rk-empty-inline"><p>No ranking for {[countryName(country), year].filter(Boolean).join(" in ")} yet.</p>{year && <button type="button" className="ct-button ct-button-soft" onClick={() => go({ country, year: "", list: "" })}>Show every year</button>}</div>}
        {/* M-132: a sponsor sits beside the lists, never in them, and changes no order. */}
        {selected && <SponsorBand page="rankings" tab={selected.audience} />}
        {selected && <section id="rk-panel" role="tabpanel" aria-labelledby={"rk-tab-" + selected.id} className="rk-panel"><RankingDetail key={selected.id} summary={selected} /></section>}
        {requested && lists.data && !all.some(list => list.id === requested) && <p className="rk-note" role="status">That ranking is no longer published, so the latest one is shown instead.</p>}
        {countries.length > 1 && <NearbyCountries countries={countries} current={country} onOpen={openCountry} onShowAll={showAll} />}
        {selected && <QuickQuestion placement="rankings" subject={selected.id} />}
      </>}
  </div>;
}

function RankingTabs({ lists, selectedId, showYear, showTopic, onSelect }: { lists: Summary[]; selectedId: string; showYear: boolean; showTopic: boolean; onSelect: (id: string) => void }) {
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
          {tabLabel(list, showYear, showTopic)}
        </button>;
      })}
    </ScrollRow>
  </div>;
}

function RankingDetail({ summary }: { summary: Summary }) {
  const result = useResource<{ list: Detail }>(rankingPath(summary.id));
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
    <RankingsRulesLine />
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

function CountryCard({ row, onOpen }: { row: CountryRow; onOpen: (code: string) => void }) {
  const latest = row.latest;
  return <button type="button" className="rk-more-card" onClick={() => onOpen(row.countryCode)}>
    <span className="rk-more-top"><span className="rk-tab-code" aria-hidden="true">{row.countryCode}</span><span>{row.lists} {row.lists === 1 ? "ranking" : "rankings"} · {row.years[0]}</span>{isTest(latest) && <span className="rk-badge">Test data</span>}</span>
    <strong>{countryName(row.countryCode)}</strong>
    {latest.leaders.length ? <ol>{latest.leaders.map((name, index) => <li key={name}><span aria-hidden="true">{index + 1}</span>{name}</li>)}</ol> : null}
    <span className="rk-more-cta">Open {countryName(row.countryCode)} <span aria-hidden="true">→</span></span>
  </button>;
}

/** Up to six other countries, from the same region first, and a way to see them all. */
function NearbyCountries({ countries, current, onOpen, onShowAll }: { countries: CountryRow[]; current: string; onOpen: (code: string) => void; onShowAll: () => void }) {
  const region = regionOf(current);
  const others = countries.filter(row => row.countryCode !== current)
    .sort((a, b) => Number(regionOf(b.countryCode) === region) - Number(regionOf(a.countryCode) === region) || b.lists - a.lists || countryName(a.countryCode).localeCompare(countryName(b.countryCode)));
  const nearby = others.some(row => regionOf(row.countryCode) === region);
  return <section className="rk-more" aria-labelledby="rk-more-title">
    <div className="rk-more-head">
      <h2 id="rk-more-title">{nearby ? "More in " + (region === "Caribbean" || region === "Middle East" ? "the " : "") + region : "Other countries"}</h2>
      {others.length > 6 && <button type="button" className="rk-more-all" onClick={onShowAll}>See all {countries.length} countries <span aria-hidden="true">→</span></button>}
    </div>
    <div className="rk-more-grid">{others.slice(0, 6).map(row => <CountryCard key={row.countryCode} row={row} onOpen={onOpen} />)}</div>
  </section>;
}

/** Every country with a ranking, grouped by region, with a search box for long lists. */
function CountryOverview({ countries, onOpen }: { countries: CountryRow[]; onOpen: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const byCode = useMemo(() => new Map(countries.map(row => [row.countryCode, row])), [countries]);
  const codes = useMemo(() => countries.map(row => row.countryCode), [countries]);
  const matches = query.trim() ? searchCountries(codes, query) : null;
  const groups = matches ? (matches.length ? [{ region: matches.length === 1 ? "1 match" : matches.length + " matches", codes: matches }] : []) : groupByRegion(codes);
  const slug = (region: string) => "rk-region-" + region.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return <div className="rk-overview">
    <div className="rk-overview-search">
      <Icon name="search" size={18} />
      <input type="search" aria-label="Find a country" placeholder={"Find a country among " + countries.length} value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    {groups.length ? groups.map(group => <section key={group.region} className="rk-more rk-region" aria-labelledby={slug(group.region)}>
      <h2 id={slug(group.region)}>{group.region} <span className="rk-region-count">{group.codes.length}</span></h2>
      <div className="rk-more-grid">{group.codes.map(code => byCode.get(code)).filter((row): row is CountryRow => Boolean(row)).map(row => <CountryCard key={row.countryCode} row={row} onOpen={onOpen} />)}</div>
    </section>) : <div className="rk-empty rk-empty-inline" role="status"><p>No country with a ranking matches “{query.trim()}”.</p></div>}
  </div>;
}

function RankingSkeleton() {
  return <div className="rk-skeleton" role="status" aria-label="Opening the ranking…">
    <div className="rk-skel-line" style={{ width: "46%" }} />
    <div className="rk-podium" aria-hidden="true"><div className="rk-top rk-top-1 rk-skel" /><div className="rk-top rk-top-2 rk-skel" /><div className="rk-top rk-top-3 rk-skel" /></div>
    {[0, 1, 2].map(index => <div key={index} className="rk-skel-row" aria-hidden="true" />)}
  </div>;
}
