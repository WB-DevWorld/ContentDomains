"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "./api";
import { postPath } from "./mode";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Staff list of live posts by article state (M-027): posts with no article, or with an
// article someone other than the AI writer wrote. Staff generate one at a time or in
// bulk. The AI writer does the writing, so the creator sees it as the AI's work.
type Show = "needs_article" | "not_ai" | "writing" | "ai" | "all";
type Item = { id: string; title: string; owner: string; managed: boolean; createdAt: string; articleStatus: string; writtenBy: string; creatorLocked: boolean; regenerating: boolean; canGenerate: boolean; blockedReason: string | null };
type Page = { show: Show; items: Item[]; next: string | null };
type Result = { queued: number; results: { id: string; queued: boolean; kind?: "write" | "rewrite"; reason?: string }[] };

const FILTERS: { value: Show; label: string }[] = [
  { value: "needs_article", label: "No article" },
  { value: "not_ai", label: "Written by someone else" },
  { value: "writing", label: "Being written" },
  { value: "ai", label: "Written by the AI writer" },
  { value: "all", label: "All live posts" },
];
const WRITTEN_BY: Record<string, string> = { none: "No article yet", ai: "The AI writer", staff: "Matlao staff", review: "A Matlao reviewer", creator: "The creator", unknown: "Has an article; writer not recorded" };

export default function ArticleList() {
  return <AccountRequired><ListContent /></AccountRequired>;
}

function ListContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.accountManagement === true;
  const [show, setShow] = useState<Show>("needs_article");
  const [before, setBefore] = useState<string[]>([]);
  const cursor = before[before.length - 1];
  const list = useResource<Page>(allowed ? `/api/admin/articles?show=${show}${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}` : null, session?.user.id ?? "public");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;

  const items = list.data?.items ?? [];
  const ready = items.filter(item => item.canGenerate);
  function pick(next: Show) { setShow(next); setBefore([]); setChosen(new Set()); setReceipt(""); setIssue(""); }
  function toggle(id: string) { setChosen(current => { const copy = new Set(current); if (copy.has(id)) copy.delete(id); else copy.add(id); return copy; }); }
  async function generate(ids: string[]) {
    if (!session || busy || !ids.length) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const result = await api<Result>("/api/admin/articles/generate", { method: "POST", csrfToken: session.csrfToken, body: { postIds: ids } });
      const skipped = result.results.filter(item => !item.queued);
      setReceipt(`${result.queued} article${result.queued === 1 ? "" : "s"} sent to the AI writer.${skipped.length ? ` ${skipped.length} skipped: ${[...new Set(skipped.map(item => item.reason))].join(" ")}` : ""} Creators are told when each article is ready.`);
      setChosen(new Set());
      list.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  return <div className="ct-page ct-moderation-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Articles</h1><p>Live posts by article. Find posts with no article, or with one the AI writer did not write, and have the AI writer write them one by one or in bulk. Posts the creator approved or edited are left alone.</p></div><button type="button" className="ct-button ct-button-soft" onClick={list.reload} disabled={list.loading}>Refresh</button></header>
    <div className="ct-chip-row" role="group" aria-label="Show">{FILTERS.map(filter => <button key={filter.value} type="button" className={"ct-chip" + (show === filter.value ? " is-active" : "")} aria-pressed={show === filter.value} onClick={() => pick(filter.value)}>{filter.label}</button>)}</div>
    {ready.length > 0 && <p className="ct-article-bulk">
      <button className="ct-button" type="button" disabled={busy || !chosen.size} onClick={() => void generate([...chosen])}>{busy ? "Sending…" : `Generate ${chosen.size || ""} selected`.replace("  ", " ")}</button>
      <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setChosen(new Set(ready.map(item => item.id)))}>Select all {ready.length} on this page</button>
      {chosen.size > 0 && <button className="ct-text-button" type="button" onClick={() => setChosen(new Set())}>Clear</button>}
    </p>}
    {receipt && <p className="ct-field-note" role="status">{receipt}</p>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {list.loading && !list.data ? <Loading text="Opening articles…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !items.length ? <p className="ct-muted">No live posts here.</p> :
      <ul className="ct-moderation-list">{items.map(item => <li key={item.id} className="ct-form-section ct-article-row">
        <label className="ct-check">
          <input type="checkbox" disabled={!item.canGenerate || busy} checked={chosen.has(item.id)} onChange={() => toggle(item.id)} aria-label={`Select ${item.title}`} />
          <span><Link href={postPath(item.id)}>{item.title}</Link></span>
        </label>
        <p className="ct-field-note">{item.owner}{item.managed ? " · curated account" : ""} · {new Date(item.createdAt).toLocaleDateString()} · Article: {item.articleStatus === "writing" || item.regenerating ? "being written by the AI writer" : WRITTEN_BY[item.writtenBy] ?? item.writtenBy}{item.creatorLocked ? " · approved or edited by the creator" : ""}</p>
        {item.canGenerate ? <button className="ct-text-button" type="button" disabled={busy} onClick={() => void generate([item.id])}>{item.writtenBy === "none" ? "Generate article" : "Rewrite with the AI writer"}</button>
          : <small className="ct-field-note">{item.blockedReason}</small>}
        {" "}<Link className="ct-text-link" href={`${postPath(item.id)}#staff-article`}>Open the article editor</Link>
      </li>)}</ul>}
    <p className="ct-article-pages">
      {before.length > 0 && <button className="ct-button ct-button-soft" type="button" onClick={() => { setBefore(before.slice(0, -1)); setChosen(new Set()); }}>Newer posts</button>}
      {list.data?.next && <button className="ct-button ct-button-soft" type="button" onClick={() => { setBefore([...before, list.data!.next!]); setChosen(new Set()); }}>Older posts</button>}
    </p>
  </div>;
}
