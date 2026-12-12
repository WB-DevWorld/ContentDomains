"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

// Staff AI panel (M-020): the search keywords and article behind a post. Keywords
// are staff-only. Staff may change only these, never the creator's own words, and
// only until the creator approves or edits the article.
type View = {
  post: { id: string; status: string; version: number; article: string; keywords: string[]; articleOrigin: string | null; creatorLockedAt: string | null; regeneration: { state: string; message: string | null } | null };
  versions: { id: string; article: string; keywords: string[]; source: string; staff: string | null; createdAt: string }[];
};
// Articles the AI writer produced are AI actions, never shown as a staff member's work (M-023).
const SOURCES: Record<string, string> = { ai: "Written by the AI writer", regenerated: "Rewritten by the AI writer", staff: "Staff edit", creator: "Creator edit", review: "Staff review" };
const words = (text: string) => text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

export function StaffArticlePanel({ postId, onChanged }: { postId: string; onChanged: () => void }) {
  const { session } = useSession();
  const staff = session?.capabilities.editorialReview === true;
  const [open, setOpen] = useState(false);
  const resource = useResource<View>(staff && open ? "/api/admin/posts/" + encodeURIComponent(postId) + "/article" : null, session?.user.id ?? "public");
  const [view, setView] = useState<View | null>(null);
  const [keywords, setKeywords] = useState("");
  const [article, setArticle] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => { if (resource.data) accept(resource.data); }, [resource.data]);
  useEffect(() => {
    if (view?.post.regeneration?.state !== "pending") return;
    const timer = setInterval(() => { if (!document.hidden) resource.reload(); }, 8000);
    return () => clearInterval(timer);
  }, [view?.post.regeneration?.state, resource.reload]);
  if (!staff) return null;
  function accept(next: View) { setView(next); setKeywords(next.post.keywords.join("\n")); setArticle(next.post.article); }
  const keywordList = () => keywords.split(/\n|,/u).map(item => item.trim()).filter(Boolean);
  async function send(path: string, method: "PUT" | "POST", body: Record<string, unknown>, done: string) {
    if (!session || !view) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { accept(await api<View>(path, { method, csrfToken: session.csrfToken, body: { version: view.post.version, ...body } })); setReceipt(done); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const base = "/api/admin/posts/" + encodeURIComponent(postId) + "/article";
  const locked = Boolean(view?.post.creatorLockedAt);
  const pending = view?.post.regeneration?.state === "pending";
  return <section id="staff-article" className="ct-moderation" aria-label="Staff article and keywords">
    <button className="ct-text-button" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? "Close article and keywords" : "Article and keywords (staff)"}</button>
    {open && <div className="ct-moderation-body">
      {resource.error && <p className="ct-error-text" role="alert">{resource.error}</p>}
      {view && <>
        {locked ? <p className="ct-info">The creator approved or edited this article on {new Date(view.post.creatorLockedAt!).toLocaleString()}. Staff can now only moderate it.</p>
          : <p className="ct-field-note">Staff may change only the article and keywords. The caption, media and other details belong to the creator.</p>}
        {view.post.regeneration && <p className={view.post.regeneration.state === "failed" ? "ct-error-text" : "ct-field-note"} role="status">{pending ? "A new article is being written…" : view.post.regeneration.state === "done" ? "The article was regenerated." : view.post.regeneration.message}</p>}
        <label>Search keywords, one per line (staff only)<textarea value={keywords} onChange={event => setKeywords(event.target.value)} disabled={locked} rows={6} /></label>
        <div className="ct-actions">
          <button className="ct-button ct-button-soft" type="button" disabled={busy || locked} onClick={() => void send(base, "PUT", { keywords: keywordList() }, "Keywords saved.")}>Save keywords</button>
          <button className="ct-button ct-button-soft" type="button" disabled={busy || locked || pending} onClick={() => void send(base + "/regenerate", "POST", { keywords: keywordList() }, "A new article is being written from the narration, post details and these keywords.")}>Regenerate article</button>
        </div>
        <label>Article<textarea value={article} onChange={event => setArticle(event.target.value)} disabled={locked} rows={14} /></label>
        <p className="ct-field-note">{words(article)} words{words(article) < 300 ? ", at least 300 needed" : ""}</p>
        <button className="ct-button" type="button" disabled={busy || locked || words(article) < 300} onClick={() => void send(base, "PUT", { article: article.trim() }, "Article saved. The earlier version is kept below.")}>Save article</button>
        {issue && <p className="ct-error-text" role="alert">{issue}</p>}
        {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
        {!!view.versions.length && <details><summary>Earlier versions ({view.versions.length})</summary><ol className="ct-moderation-history">{view.versions.map(version => <li key={version.id}><strong>{SOURCES[version.source] ?? version.source}</strong>{version.staff ? (version.source === "regenerated" ? ` at ${version.staff}’s request` : ` by ${version.staff}`) : ""}, {new Date(version.createdAt).toLocaleString()} · {words(version.article)} words{!locked && <> · <button className="ct-text-button" type="button" onClick={() => { setArticle(version.article); setKeywords(version.keywords.join("\n")); }}>Load into editor</button></>}</li>)}</ol></details>}
      </>}
    </div>}
  </section>;
}
