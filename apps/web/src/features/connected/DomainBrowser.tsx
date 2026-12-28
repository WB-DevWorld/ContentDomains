"use client";

import Link from "next/link";
import { useEarlyText } from "./early-text";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import Icon from "@/components/Icon";
import {
  contentDomains, domainFamilies, filterDomains, normalizeDomainShortlist,
  type ContentDomain, type DomainFamily,
} from "./domain-registry";
import {
  domainShortlistChange, domainShortlistIsTemporary, domainShortlistSnapshot, toggleDomainShortlist,
} from "./domain-shortlist";
import { useSession } from "./session";
import "./v10-domains.css";

const familyArt: Record<DomainFamily, { color: string; tint: string; path: string }> = {
  "Beauty & style": { color: "#763c60", tint: "#f0e3eb", path: "M12 6c0 0 6 4 6 11a6 6 0 0 1-12 0c0-7 6-11 6-11Zm-5 9c3 1 7 1 10 0M8 4l4-1 4 1M12 7v8" },
  "Celebrations": { color: "#9a4d36", tint: "#fae9df", path: "M4 21 8 8l9 9-13 4ZM8 8l9 9M14 4l-1 4M20 9l-3 1M17 2l1 2M22 14l-2-1M18 6l2-2" },
  "Homes & spaces": { color: "#426757", tint: "#e6eee7", path: "m3 11 9-8 9 8M5 10v11h14V10M10 21v-7h4v7M9 9h6" },
  "Design & business": { color: "#52548d", tint: "#e9e8f5", path: "M3 5h18v15H3V5ZM3 10h18M9 10v10M6 7.5h.1M10 7.5h.1M13 14h5M13 17h3" },
  "Experiences": { color: "#36717e", tint: "#e4f0f1", path: "M19 9c0 5-7 12-7 12S5 14 5 9a7 7 0 1 1 14 0ZM15 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" },
  "Technology": { color: "#4b607f", tint: "#e7edf5", path: "M3 4h18v12H3V4ZM8 21h8M12 16v5M7 8h5M7 11h9" },
};

function DomainArtwork({ domain }: { domain: ContentDomain }) {
  if (domain.id === "hair") return (
    <div className="md-domain-art md-hair-art">
      <img src="/media/braids-sm.webp" alt="" width={440} height={400} />
      <span>Start with a look.</span>
    </div>
  );
  const art = familyArt[domain.family];
  return (
    <div className="md-domain-art" style={{ "--field-ink": art.color, "--field-tint": art.tint } as CSSProperties} aria-hidden="true">
      <span className="md-art-orbit" />
      <span className="md-art-tile" />
      <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round"><path d={art.path} /></svg>
      <span className="md-art-caption">{domain.examples[0]}</span>
    </div>
  );
}

export function ConnectedDomains() {
  const { session } = useSession();
  const accountId = session?.account.id ?? "guest";
  const raw = useSyncExternalStore(
    listener => {
      const notify = () => listener();
      window.addEventListener("storage", notify);
      window.addEventListener(domainShortlistChange, notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener(domainShortlistChange, notify);
      };
    },
    () => domainShortlistSnapshot(accountId),
    () => "[]",
  );
  const shortlist = normalizeDomainShortlist(raw);
  const [query, setQuery] = useState("");
  const searchBox = useEarlyText(setQuery);
  const [family, setFamily] = useState<DomainFamily | "All fields">("All fields");
  const [savedOnly, setSavedOnly] = useState(false);
  const [message, setMessage] = useState("");
  const [storageNote, setStorageNote] = useState("");
  const matches = filterDomains(query, family, savedOnly ? shortlist : undefined);
  const temporary = domainShortlistIsTemporary(accountId) || Boolean(storageNote);

  function save(domain: ContentDomain) {
    const removing = shortlist.includes(domain.id);
    const result = toggleDomainShortlist(accountId, domain.id);
    if (result === "ignored") return;
    setStorageNote(result === "temporary" ? "Storage is unavailable. Your shortlist will last for this visit." : "");
    setMessage(domain.name + (removing ? " removed from your shortlist." : " saved to your shortlist."));
  }
  function reset() {
    setQuery("");
    setFamily("All fields");
    setSavedOnly(false);
  }
  return (
    <div className="md-domains">
      <nav className="md-breadcrumb" aria-label="Breadcrumb"><Link href="/explore/">Explore</Link><span aria-hidden="true">/</span><span aria-current="page">Fields of inspiration</span></nav>
      <header className="md-domain-intro">
        <div className="md-intro-copy">
          <p className="md-kicker">The wider world of Matlao</p>
          <h1>What would you<br className="md-title-break" /> like to <em>create?</em></h1>
          <p>Start with Hair. The other fields are visible so you can save the ones that inspire you. Only Hair is open for publishing.</p>
          <div className="md-intro-actions"><Link className="md-primary" href="/">Open Hair</Link><a className="md-text-link" href="#fields">Browse the possibilities</a></div>
        </div>
        <aside className="md-intro-note" aria-label="What is open">
          <span className="md-note-mark"><Icon name="discover" size={27} /></span>
          <strong>One community to start.<br />Room for many kinds of creativity.</strong>
          <p>Hair is open. The other 19 fields are proposals, with no launch dates yet.</p>
        </aside>
      </header>
      <section className="md-field-section" id="fields" aria-labelledby="fields-heading">
        <div className="md-fields-heading"><div><p className="md-kicker">Find your next idea</p><h2 id="fields-heading">Fields of inspiration</h2></div><button type="button" className={"md-shortlist-toggle" + (savedOnly ? " selected" : "")} aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}><Icon name="saved" size={18} fill={savedOnly} />Your shortlist <span>{shortlist.length}</span></button></div>
        <div className="md-search-wrap"><Icon name="search" size={20} /><label className="md-visually-hidden" htmlFor="domain-query">Search fields, occasions and ideas</label><input ref={searchBox} id="domain-query" type="search" placeholder="Try kente, funeral, room ideas or a gaming setup" value={query} onChange={event => setQuery(event.target.value)} />{query && <button type="button" aria-label="Clear field search" onClick={() => setQuery("")}><Icon name="x" size={18} /></button>}</div>
        <div className="md-family-filters" aria-label="Filter fields by family">{(["All fields", ...domainFamilies] as const).map(item => <button type="button" key={item} onClick={() => setFamily(item)} aria-pressed={family === item} className={family === item ? "selected" : ""}>{item}</button>)}</div>
        <div className="md-results-note"><p role="status">{matches.length} {matches.length === 1 ? "field" : "fields"}{savedOnly ? " in your shortlist" : " to explore"}{query.trim() ? " matching “" + query.trim() + "”" : ""}</p><span>Your shortlist is kept on this device only.</span></div>
        {temporary && <p className="md-storage-notice" role="status">{storageNote || "Storage is unavailable. Your shortlist will last for this visit."}</p>}
        <p className="md-visually-hidden" aria-live="polite">{message}</p>
        {matches.length ? <div className="md-domain-grid">{matches.map(domain => {
          const saved = shortlist.includes(domain.id);
          const open = domain.readiness === "preview";
          return <article className={"md-domain-card" + (open ? "" : " is-planned")} key={domain.id} id={"field-" + domain.id}>
            <DomainArtwork domain={domain} />
            <div className="md-card-body">
              <div className="md-card-meta"><span>{domain.family}</span><span className={"md-readiness " + domain.readiness}>{open ? "Open" : "Not open for publishing yet"}</span></div>
              <div className="md-card-title"><h3>{domain.name}</h3><button type="button" aria-label={(saved ? "Remove " : "Save ") + domain.name + (saved ? " from shortlist" : " to shortlist")} aria-pressed={saved} className={"md-save-field" + (saved ? " saved" : "")} onClick={() => save(domain)}><Icon name="saved" size={20} fill={saved} /></button></div>
              <p className="md-card-summary">{domain.summary}</p>
              <div className="md-example-tags" aria-label="Examples">{domain.examples.map(example => <span key={example}>{example}</span>)}</div>
              <details className="md-domain-details"><summary>Ideas & details<Icon name="down" size={17} /></summary><div className="md-details-content">
                <p className="md-detail-examples">{domain.examples.join(" · ")}</p>
                <h4>Ideas to look for</h4><ul>{domain.searchIdeas.map(idea => <li key={idea}>{idea}</li>)}</ul>
                <h4>From inspiration to action</h4><p>{domain.nextAction}</p>
                <h4>Why it is on the list</h4><p>{domain.rationale}</p>
                {open ? <Link className="md-primary" href="/">Open Hair</Link> : <p className="md-proposed-note">This field is not open for publishing or provider enquiries yet. Saving it does not join a waitlist.</p>}
              </div></details>
            </div>
          </article>;
        })}</div> : <div className="md-domain-empty"><Icon name={savedOnly ? "saved" : "search"} size={32} /><h3>{savedOnly && !shortlist.length ? "Keep the fields you love close" : "No fields match this view"}</h3><p>{savedOnly && !shortlist.length ? "Save a field using its bookmark, then find it here." : "Try a wider idea or clear the filters. Occasions can appear in several fields."}</p><button className="md-primary" type="button" onClick={reset}>Browse all fields</button></div>}
      </section>
      <footer className="md-domains-footer"><Icon name="info" size={19} /><p>A wedding, funeral or graduation can inspire outfits, photographs, food and design. Search the occasion to explore all the relevant fields.</p></footer>
    </div>
  );
}
