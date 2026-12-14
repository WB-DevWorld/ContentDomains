"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { MorePosts, usePages } from "./post-pages";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { PASTE_COLUMNS, entryLines, parseEntryLines, parsePastedKeywords, parseSourceLines, sourceLines, type KeywordSource } from "./research-paste";

// Keyword research and hairstyle rankings for staff (M-034). Every number shown here was
// reported by the named source; an empty cell means the source did not report it.
type Keyword = { id: string; keyword: string; source: KeywordSource; sourceDetail: string; batchId: string; countryCode: string; locality: string | null; language: string;
  observedOn: string; periodStart: string | null; periodEnd: string | null; monthlySearchVolume: number | null; trendIndex: number | null; competition: number | null; cpcUsd: number | null };
type Batch = { id: string; source: KeywordSource; sourceDetail: string; countryCode: string; locality: string | null; language: string; observedOn: string; rows: number; importedAt: string };
type KeywordPage = { items: Keyword[]; nextCursor: string | null; batches?: Batch[] };
type WriterKeywords = { items: { keyword: string; countryCode: string; posts: number; lastPublishedAt: string | null }[] };
type Source = { name: string; url?: string; retrievedOn: string; note?: string };
type ListSummary = { id: string; domainId?: string; topic?: string; audience: "female" | "male" | "everyone"; countryCode: string; year: number; method: string; status: "draft" | "published" | "withdrawn"; version: number;
  updatedAt: string; publishedAt: string | null; withdrawnReason: string | null; entries: number };
type RankingList = Omit<ListSummary, "entries"> & { sources: Source[]; methodology: string; entries: { position: number; styleName: string; evidence: string }[] };

const SOURCE_LABEL: Record<KeywordSource, string> = { dataforseo: "DataForSEO", search_trends: "Search trends" };
const STATUS_LABEL = { draft: "Draft", published: "Published", withdrawn: "Withdrawn" };
const AUDIENCE_LABEL = { female: "Female hairstyles", male: "Male hairstyles", everyone: "Hairstyles for everyone" };
/** A ranking's title: Hair keeps "Female hairstyles"; other domains name their topic (M-110). */
function rankingTitle(list: Pick<ListSummary, "domainId" | "topic" | "audience" | "countryCode" | "year">) {
  const who = !list.domainId || list.domainId === "hair" ? AUDIENCE_LABEL[list.audience]
    : `${list.topic ? list.topic.charAt(0).toUpperCase() + list.topic.slice(1) : list.domainId}${list.audience === "everyone" ? "" : list.audience === "female" ? " · female" : " · male"}`;
  return `${who} · ${list.countryCode} · ${list.year}`;
}
/** Every domain staff have added, for the import and ranking forms (Admin › Content domains). */
function useDomainChoices() {
  const { session } = useSession();
  const domains = useResource<{ domains: { id: string; name: string }[] }>("/api/admin/content-domains", viewerScope(session));
  return domains.data?.domains.length ? domains.data.domains : [{ id: "hair", name: "Hair" }];
}
const shown = (value: number | null, format: (value: number) => string = String) => value === null ? "—" : format(value);
const today = () => new Date().toISOString().slice(0, 10);

export default function ResearchTools() {
  return <AccountRequired><ResearchContent /></AccountRequired>;
}

function ResearchContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true;
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page ct-settings-page ct-research">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Keywords and rankings</h1>
      <p>Import keyword data from search trends and DataForSEO, see the keywords the AI writer used, and prepare hairstyle rankings. Every figure must come from a named source. Leave a cell empty when the source did not report it.</p></div></header>
    <KeywordSection />
    <RankingSection />
  </div>;
}

function KeywordSection() {
  const { session } = useSession();
  const [filters, setFilters] = useState({ country: "", source: "", q: "" });
  const [applied, setApplied] = useState(filters);
  const query = new URLSearchParams(Object.entries(applied).filter(([, value]) => value)).toString();
  const page = usePages<Keyword, KeywordPage>("/api/admin/keywords" + (query ? "?" + query : ""), viewerScope(session));
  const writer = useResource<WriterKeywords>("/api/admin/keywords/ai-writer" + (applied.country ? "?country=" + encodeURIComponent(applied.country) : ""), viewerScope(session));
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const domainChoices = useDomainChoices();
  const [form, setForm] = useState({ domain: "hair", source: "dataforseo" as KeywordSource, sourceDetail: "", countryCode: "GH", language: "en", locality: "", observedOn: today(), periodStart: "", periodEnd: "", rows: "" });
  const [skipped, setSkipped] = useState<{ row: number; keyword?: string; error: string }[]>([]);
  const pasted = parsePastedKeywords(form.rows, form.source);

  async function importRows() {
    if (!session) return;
    if (!pasted.length) { setIssue("Paste at least one row."); return; }
    setBusy("import"); setIssue(""); setReceipt(""); setSkipped([]);
    try {
      const result = await api<{ imported: number; skipped: { row: number; keyword?: string; error: string }[] }>("/api/admin/keywords/import", { method: "POST", csrfToken: session.csrfToken, body: {
        domain: form.domain, source: form.source, sourceDetail: form.sourceDetail, countryCode: form.countryCode, language: form.language, locality: form.locality || undefined,
        observedOn: form.observedOn, periodStart: form.periodStart || undefined, periodEnd: form.periodEnd || undefined, rows: pasted,
      } });
      setReceipt(`Imported ${result.imported} keyword${result.imported === 1 ? "" : "s"}.`);
      setSkipped(result.skipped);
      setForm({ ...form, rows: "" });
      page.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function removeBatch(batch: Batch) {
    if (!session) return;
    setBusy("remove:" + batch.id); setIssue(""); setReceipt("");
    try { const result = await api<{ removed: number }>(`/api/admin/keywords/batches/${encodeURIComponent(batch.id)}`, { method: "DELETE", csrfToken: session.csrfToken }); setReceipt(`Removed that import and its ${result.removed} keywords.`); page.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }

  return <>
    <form className="ct-form" onSubmit={event => { event.preventDefault(); void importRows(); }}>
      <fieldset className="ct-form-section"><legend><h2>Import keywords</h2></legend>
        <div className="ct-inline-fields">
          <label>Content domain <select value={form.domain} onChange={event => setForm({ ...form, domain: event.target.value })}>{domainChoices.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></label>
          <label>Source <select value={form.source} onChange={event => setForm({ ...form, source: event.target.value as KeywordSource })}><option value="dataforseo">DataForSEO</option><option value="search_trends">Search trends</option></select></label>
          <label>Country code <input value={form.countryCode} maxLength={2} onChange={event => setForm({ ...form, countryCode: event.target.value.toUpperCase() })} /></label>
          <label>Language <input value={form.language} maxLength={20} onChange={event => setForm({ ...form, language: event.target.value })} /></label>
          <label>Locality, if the data is for one <input value={form.locality} maxLength={160} onChange={event => setForm({ ...form, locality: event.target.value })} /></label>
        </div>
        <label>Where the rows came from <input value={form.sourceDetail} maxLength={500} placeholder="For example: Google Trends, Ghana, past 12 months, Beauty & Fitness" onChange={event => setForm({ ...form, sourceDetail: event.target.value })} /></label>
        <div className="ct-inline-fields">
          <label>Date the data was read <input type="date" value={form.observedOn} max={today()} onChange={event => setForm({ ...form, observedOn: event.target.value })} /></label>
          <label>Period start <input type="date" value={form.periodStart} onChange={event => setForm({ ...form, periodStart: event.target.value })} /></label>
          <label>Period end <input type="date" value={form.periodEnd} onChange={event => setForm({ ...form, periodEnd: event.target.value })} /></label>
        </div>
        <label>Rows <textarea rows={6} value={form.rows} placeholder={PASTE_COLUMNS[form.source]} onChange={event => setForm({ ...form, rows: event.target.value })} /></label>
        <p className="ct-field-note">Paste from a spreadsheet or CSV, one keyword per line: {PASTE_COLUMNS[form.source]}. A header row is skipped. {form.source === "search_trends" ? "Search trends give relative interest only, so volume and cost columns are not accepted." : "DataForSEO rows do not take a trends index."}</p>
        {issue && <Problem message={issue} />}
        {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
        {!!skipped.length && <div className="ct-info is-warning"><strong>{skipped.length} row{skipped.length === 1 ? " was" : "s were"} not imported.</strong><ul>{skipped.slice(0, 20).map(row => <li key={row.row}>Row {row.row}{row.keyword ? ` (${row.keyword})` : ""}: {row.error}</li>)}</ul></div>}
        <div className="ct-actions"><button className="ct-button" type="submit" disabled={!!busy}>{busy === "import" ? "Importing…" : `Import ${pasted.length || ""} row${pasted.length === 1 ? "" : "s"}`}</button></div>
      </fieldset>
    </form>

    <section className="ct-form-section"><h2>Imported keywords</h2>
      <form className="ct-inline-fields" onSubmit={event => { event.preventDefault(); setApplied(filters); }}>
        <label>Country <input value={filters.country} maxLength={2} placeholder="All" onChange={event => setFilters({ ...filters, country: event.target.value.toUpperCase() })} /></label>
        <label>Source <select value={filters.source} onChange={event => setFilters({ ...filters, source: event.target.value })}><option value="">All</option><option value="dataforseo">DataForSEO</option><option value="search_trends">Search trends</option></select></label>
        <label>Contains <input value={filters.q} maxLength={120} onChange={event => setFilters({ ...filters, q: event.target.value })} /></label>
        <button className="ct-button ct-button-soft" type="submit">Filter</button>
      </form>
      {page.error ? <Problem message={page.error} retry={page.reload} /> : !page.data ? <Loading text="Opening keywords…" /> : !page.items.length ? <p className="ct-muted">No imported keywords{query ? " match" : " yet"}.</p> : <>
        <div className="ct-table-scroll"><table className="ct-settings-prices"><thead><tr><th scope="col">Keyword</th><th scope="col">Where</th><th scope="col">Volume</th><th scope="col">Interest</th><th scope="col">Competition</th><th scope="col">CPC</th><th scope="col">Source</th></tr></thead><tbody>
          {page.items.map(item => <tr key={item.id}><th scope="row">{item.keyword}</th><td>{item.locality ? `${item.locality}, ` : ""}{item.countryCode} · {item.language}</td>
            <td>{shown(item.monthlySearchVolume, value => value.toLocaleString())}</td><td>{shown(item.trendIndex)}</td><td>{shown(item.competition)}</td><td>{shown(item.cpcUsd, value => "$" + value.toFixed(2))}</td>
            <td><small>{SOURCE_LABEL[item.source]}, read {item.observedOn}{item.periodStart || item.periodEnd ? `, for ${item.periodStart ?? "…"} to ${item.periodEnd ?? "…"}` : ""}. {item.sourceDetail}</small></td></tr>)}
        </tbody></table></div>
        <MorePosts nextCursor={page.nextCursor} more={page.more} busy={page.moreBusy} error={page.moreError} count={page.items.length} label="Show more keywords" noun={["keyword", "keywords"]} />
      </>}
      {!!page.data?.batches?.length && <>
        <h3>Recent imports</h3>
        <ul className="ct-plain-list">{page.data.batches.map(batch => <li key={batch.id}>{SOURCE_LABEL[batch.source]} · {batch.countryCode} · {batch.rows} rows · read {batch.observedOn}. {batch.sourceDetail}{" "}
          <button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void removeBatch(batch)}>{busy === "remove:" + batch.id ? "Removing…" : "Remove this import"}</button></li>)}</ul>
      </>}
    </section>

    <section className="ct-form-section"><h2>Keywords from the AI writer</h2>
      <p className="ct-field-note">Keywords the writer drew from published posts{applied.country ? ` in ${applied.country}` : ""}. They have no search volume because nothing measured one.</p>
      {writer.error ? <Problem message={writer.error} retry={writer.reload} /> : !writer.data ? <Loading text="Opening writer keywords…" /> : !writer.data.items.length ? <p className="ct-muted">No writer keywords yet.</p> :
        <div className="ct-table-scroll"><table className="ct-settings-prices"><thead><tr><th scope="col">Keyword</th><th scope="col">Country</th><th scope="col">Posts</th></tr></thead><tbody>
          {writer.data.items.map(item => <tr key={item.countryCode + item.keyword}><th scope="row">{item.keyword}</th><td>{item.countryCode}</td><td>{item.posts}</td></tr>)}
        </tbody></table></div>}
    </section>
  </>;
}

function RankingSection() {
  const { session } = useSession();
  const lists = useResource<{ canPublish: boolean; items: ListSummary[] }>("/api/admin/rankings", viewerScope(session));
  const [openId, setOpenId] = useState<string | null>(null);
  const domainChoices = useDomainChoices();
  const [create, setCreate] = useState({ domain: "hair", topic: "", audience: "female", countryCode: "GH", year: String(new Date().getUTCFullYear() - 1) });
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");

  async function createList() {
    if (!session) return;
    setBusy("create"); setIssue("");
    try { const result = await api<{ list: RankingList }>("/api/admin/rankings", { method: "POST", csrfToken: session.csrfToken, body: { ...create, topic: create.topic.trim() || undefined, year: Number(create.year) } }); lists.reload(); setOpenId(result.list.id); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }

  return <section className="ct-form-section"><h2>Rankings</h2>
    <p className="ct-field-note">Hairstyle rankings, and rankings for each domain added in <Link href="/admin/content-domains/">Content domains</Link>. A new domain needs one published ranking before it can open for posts. Top styles per country and year, from search trends, surveys and similar sources. Every place needs evidence from a named source; a list can be shorter than 100 when the sources rank fewer. An admin publishes.</p>
    {lists.error ? <Problem message={lists.error} retry={lists.reload} /> : !lists.data ? <Loading text="Opening rankings…" /> : <>
      {!lists.data.items.length ? <p className="ct-muted">No rankings yet.</p> :
        <div className="ct-table-scroll"><table className="ct-settings-prices"><thead><tr><th scope="col">Ranking</th><th scope="col">Entries</th><th scope="col">Status</th><th scope="col"></th></tr></thead><tbody>
          {lists.data.items.map(list => <tr key={list.id}><th scope="row">{rankingTitle(list)}</th><td>{list.entries}</td><td>{STATUS_LABEL[list.status]}</td>
            <td><button className="ct-button ct-button-soft" type="button" onClick={() => setOpenId(list.id)}>Open</button></td></tr>)}
        </tbody></table></div>}
      <form className="ct-inline-fields" onSubmit={event => { event.preventDefault(); void createList(); }}>
        <label>Content domain <select value={create.domain} onChange={event => setCreate({ ...create, domain: event.target.value, audience: event.target.value === "hair" && create.audience === "everyone" ? "female" : create.audience })}>{domainChoices.map(domain => <option key={domain.id} value={domain.id}>{domain.name}</option>)}</select></label>
        {create.domain !== "hair" && <label>Topic <input value={create.topic} maxLength={80} placeholder={(domainChoices.find(domain => domain.id === create.domain)?.name ?? "").toLowerCase()} onChange={event => setCreate({ ...create, topic: event.target.value })} /></label>}
        <label>Audience <select value={create.audience} onChange={event => setCreate({ ...create, audience: event.target.value })}><option value="female">Female</option><option value="male">Male</option>{create.domain !== "hair" && <option value="everyone">Everyone</option>}</select></label>
        <label>Country code <input value={create.countryCode} maxLength={2} onChange={event => setCreate({ ...create, countryCode: event.target.value.toUpperCase() })} /></label>
        <label>Year <input type="number" min="2020" max={new Date().getUTCFullYear()} value={create.year} onChange={event => setCreate({ ...create, year: event.target.value })} /></label>
        <button className="ct-button" type="submit" disabled={!!busy}>{busy === "create" ? "Starting…" : "Start a ranking"}</button>
      </form>
      {issue && <Problem message={issue} />}
      {openId && <RankingEditor key={openId} id={openId} canPublish={lists.data.canPublish} changed={lists.reload} />}
    </>}
  </section>;
}

function RankingEditor({ id, canPublish, changed }: { id: string; canPublish: boolean; changed(): void }) {
  const { session } = useSession();
  const loaded = useResource<{ list: RankingList }>(`/api/admin/rankings/${encodeURIComponent(id)}`, viewerScope(session));
  const [list, setList] = useState<RankingList | null>(null);
  const [draft, setDraft] = useState({ sources: "", methodology: "", entries: "", reason: "" });
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  function show(next: RankingList) { setList(next); setDraft({ sources: sourceLines(next.sources), methodology: next.methodology, entries: entryLines(next.entries), reason: "" }); }
  useEffect(() => { if (loaded.data) show(loaded.data.list); }, [loaded.data]);
  if (loaded.error) return <Problem message={loaded.error} retry={loaded.reload} />;
  if (!list) return <Loading text="Opening the ranking…" />;
  const entries = parseEntryLines(draft.entries);
  const locked = list.status === "published";

  async function act(label: string, path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(label); setIssue(""); setReceipt("");
    try { const result = await api<{ list: RankingList }>(path, { method, csrfToken: session.csrfToken, body }); show(result.list); setReceipt(done); changed(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const base = `/api/admin/rankings/${encodeURIComponent(list.id)}`;
  return <form className="ct-form" onSubmit={event => { event.preventDefault(); void act("save", base, "PUT", { version: list.version, sources: parseSourceLines(draft.sources), methodology: draft.methodology, entries }, "Saved as a draft."); }}>
    <h3>{rankingTitle(list)} <small>· {STATUS_LABEL[list.status]}</small></h3>
    {list.status === "withdrawn" && list.withdrawnReason && <p className="ct-field-note">Withdrawn: {list.withdrawnReason}</p>}
    <label>Sources, one per line: name | link | date read (YYYY-MM-DD) | note <textarea rows={3} value={draft.sources} disabled={locked} onChange={event => setDraft({ ...draft, sources: event.target.value })} /></label>
    <label>How the order was set <textarea rows={3} value={draft.methodology} maxLength={2000} disabled={locked} onChange={event => setDraft({ ...draft, methodology: event.target.value })} /></label>
    <label>Entries in ranking order, one per line: style name | evidence ({entries.length} of up to 100) <textarea rows={10} value={draft.entries} disabled={locked} onChange={event => setDraft({ ...draft, entries: event.target.value })} /></label>
    {issue && <Problem message={issue} />}
    {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
    <div className="ct-actions">
      {!locked && <button className="ct-button" type="submit" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save draft"}</button>}
      {!locked && canPublish && <button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void act("publish", base + "/publish", "POST", { version: list.version }, "Published.")}>{busy === "publish" ? "Publishing…" : "Publish"}</button>}
    </div>
    {locked && canPublish && <div className="ct-inline-fields">
      <label>Reason to withdraw <input value={draft.reason} maxLength={500} onChange={event => setDraft({ ...draft, reason: event.target.value })} /></label>
      <button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void act("withdraw", base + "/withdraw", "POST", { version: list.version, reason: draft.reason }, "Withdrawn. You can edit it again.")}>{busy === "withdraw" ? "Withdrawing…" : "Withdraw"}</button>
    </div>}
    {locked && <p className="ct-field-note">Published lists cannot be edited. {canPublish ? "Withdraw it first." : "An admin can withdraw it."}</p>}
  </form>;
}
