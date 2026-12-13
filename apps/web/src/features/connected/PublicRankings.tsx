"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useResource } from "./resource";
import { Loading, Problem } from "./Shell";

// Published hairstyle rankings (M-034, M-037). Every place shows the evidence the
// ranking's sources gave for it; nothing here is computed or estimated by Matlao.
type Summary = { id: string; audience: "female" | "male" | "everyone"; countryCode: string; year: number; method: string; publishedAt: string | null; entries: number };
type Detail = Summary & { methodology: string; sources: { name: string; url?: string; retrievedOn: string; note?: string }[]; entries: { position: number; styleName: string; evidence: string }[] };
const AUDIENCE = { female: "Women’s hairstyles", male: "Men’s hairstyles", everyone: "Hairstyles for everyone" };
const countryName = (code: string) => { try { return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code; } catch { return code; } };
const title = (list: Summary) => `${AUDIENCE[list.audience]} in ${countryName(list.countryCode)}, ${list.year}`;

export default function PublicRankings() {
  const id = useSearchParams().get("id");
  return id ? <RankingDetail id={id} /> : <RankingList />;
}

function RankingList() {
  const [filters, setFilters] = useState({ country: "", year: "", audience: "" });
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const lists = useResource<{ items: Summary[] }>("/api/rankings" + (query ? "?" + query : ""));
  const years = Array.from({ length: new Date().getUTCFullYear() - 2019 }, (_, index) => String(new Date().getUTCFullYear() - index));
  return <div className="ct-page ct-narrow">
    <header className="ct-heading"><div><span className="ct-eyebrow">Rankings</span><h1>Top hairstyles</h1><p>The most popular hairstyles by country and year, from search trends, surveys and similar sources. Each place lists its evidence.</p></div></header>
    <div className="ct-inline-fields">
      <label>Country code <input value={filters.country} maxLength={2} placeholder="All" onChange={event => setFilters({ ...filters, country: event.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} /></label>
      <label>Year <select value={filters.year} onChange={event => setFilters({ ...filters, year: event.target.value })}><option value="">All</option>{years.map(year => <option key={year} value={year}>{year}</option>)}</select></label>
      <label>For <select value={filters.audience} onChange={event => setFilters({ ...filters, audience: event.target.value })}><option value="">Everyone</option><option value="female">Women</option><option value="male">Men</option></select></label>
    </div>
    {lists.error ? <Problem message={lists.error} retry={lists.reload} /> : !lists.data ? <Loading text="Opening rankings…" /> : !lists.data.items.length
      ? <p className="ct-muted">{query ? "No published ranking matches." : "No rankings are published yet."}</p>
      : <div className="ct-profile-links">{lists.data.items.map(list => <Link key={list.id} href={"/rankings/?id=" + encodeURIComponent(list.id)}><strong>{title(list)}</strong><span>{list.entries} hairstyle{list.entries === 1 ? "" : "s"}</span></Link>)}</div>}
  </div>;
}

function RankingDetail({ id }: { id: string }) {
  const result = useResource<{ list: Detail }>("/api/rankings/" + encodeURIComponent(id));
  const missing = Boolean(result.error && /not found/i.test(result.error));
  const list = result.data?.list;
  return <div className="ct-page ct-narrow">
    <Link className="ct-portfolio-back" href="/rankings/"><span aria-hidden="true">‹</span> All rankings</Link>
    {missing ? <h1>This ranking is unavailable.</h1> : result.error ? <Problem message={result.error} retry={result.reload} /> : !list ? <Loading text="Opening the ranking…" /> : <>
      <header className="ct-heading"><div><span className="ct-eyebrow">Rankings</span><h1>{title(list)}</h1>{list.publishedAt && <p>Published {new Date(list.publishedAt).toLocaleDateString()}</p>}</div></header>
      <ol className="ct-ranking">{list.entries.map(entry => <li key={entry.position} value={entry.position}><strong>{entry.styleName}</strong><small>{entry.evidence}</small></li>)}</ol>
      <section className="ct-form-section"><h2>How this ranking was made</h2><p>{list.methodology}</p>
        <h3>Sources</h3><ul>{list.sources.map(source => <li key={source.name + source.retrievedOn}>{source.url ? <a className="ct-text-link" href={source.url} rel="noopener noreferrer nofollow" target="_blank">{source.name}</a> : source.name}, read {source.retrievedOn}{source.note ? `. ${source.note}` : ""}</li>)}</ul></section>
    </>}
  </div>;
}
