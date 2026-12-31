"use client";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

// Staff AI panel (M-020): the search keywords and article behind a post. Keywords
// are staff-only. Staff may change only these, never the creator's own words, and
// only until the creator approves or edits the article.
type View = {
  post: { id: string; status: string; version: number; article: string; keywords: string[]; articleOrigin: string | null; creatorLockedAt: string | null; regeneration: { state: string; message: string | null } | null;
    lockedBy: "creator" | "manager" | null; canEdit: boolean; needsStaff: string | null; transcriptMissing: boolean; littleMaterial: boolean; attemptsSpent: string | null };
  versions: { id: string; article: string; keywords: string[]; source: string; staff: string | null; createdAt: string }[];
  attempts: { id: string; written: boolean; model: string; estimatedCostUsd: number; createdAt: string }[];
};
const cost = (value: number) => "$" + value.toFixed(value < 0.01 ? 4 : 3);
// Articles the AI writer produced are AI actions, never shown as a staff member's work (M-023).
const SOURCES: Record<string, string> = { ai: "Written by the AI writer", regenerated: "Rewritten by the AI writer", staff: "Staff edit", creator: "Creator edit", review: "Staff review" };
const words = (text: string) => text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;

export function StaffArticlePanel({ postId, onChanged }: { postId: string; onChanged: () => void }) {
  const { session } = useSession();
  const staff = session?.capabilities.editorialReview === true;
  const [open, setOpen] = useState(false);
  const resource = useResource<View>(staff && open ? "/api/admin/posts/" + encodeURIComponent(postId) + "/article" : null, session?.user.id ?? "public");
  const [view, setView] = useState<View | null>(null);
  const shown = useRef<View | null>(null);
  const [keywords, setKeywords] = useState("");
  const [article, setArticle] = useState("");
  const [spoken, setSpoken] = useState("");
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
  // An answer replaces a box only when its words were just saved or nobody changed them: half-typed words stay.
  function accept(next: View, saved: Record<string, unknown> = {}) {
    const last = shown.current?.post, lines = (list: string[]) => list.join("\n");
    shown.current = next;
    setView(next);
    setKeywords(typed => !last || "keywords" in saved || typed === lines(last.keywords) ? lines(next.post.keywords) : typed);
    setArticle(typed => !last || "article" in saved || typed === last.article ? next.post.article : typed);
    if ("transcript" in saved) setSpoken("");
  }
  const keywordList = () => keywords.split(/\n|,/u).map(item => item.trim()).filter(Boolean);
  async function send(path: string, method: "PUT" | "POST", body: Record<string, unknown>, done: string) {
    if (!session || !view) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { accept(await api<View>(path, { method, csrfToken: session.csrfToken, body: { version: view.post.version, ...body } }), body); setReceipt(done); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const base = "/api/admin/posts/" + encodeURIComponent(postId) + "/article";
  const canEdit = view?.post.canEdit === true;
  const lockedOn = view?.post.creatorLockedAt ? new Date(view.post.creatorLockedAt).toLocaleString() : "";
  const pending = view?.post.regeneration?.state === "pending";
  return <section id="staff-article" className="ct-moderation" aria-label="Staff article and keywords">
    <button className="ct-text-button" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? "Close article and keywords" : "Article and keywords (staff)"}</button>
    {open && <div className="ct-moderation-body">
      {resource.error && <p className="ct-error-text" role="alert">{resource.error}</p>}
      {view && <>
        {!canEdit ? <p className="ct-info">{view.post.lockedBy === "manager" ? `A Matlao account manager took over this curated post on ${lockedOn}. Account managers can still edit it; other staff can only moderate it.` : `The creator approved or edited this article on ${lockedOn}. Staff can now only moderate it.`}</p>
          : view.post.lockedBy === "manager" ? <p className="ct-field-note">Account managers look after this curated post since {lockedOn}. You can keep editing it; other staff can’t.</p>
          : <p className="ct-field-note">Staff may change only the article and keywords. The caption, media and other details belong to the creator.</p>}
        {view.post.regeneration && <p className={view.post.regeneration.state === "failed" ? "ct-error-text" : "ct-field-note"} role="status">{pending ? "A new article is being written…" : view.post.regeneration.state === "done" ? "The article was regenerated." : view.post.regeneration.message}</p>}
        {view.post.needsStaff && <p className="ct-field-note">{view.post.needsStaff}</p>}
        {view.post.transcriptMissing && canEdit && <>
          <label>Words of the voice note<textarea value={spoken} onChange={event => setSpoken(event.target.value)} rows={6} maxLength={16000} aria-describedby="sa-words-note" /></label>
          <p id="sa-words-note" className="ct-field-note">This voice note has no transcript. Listen to the voice note on this page and type exactly what is said. Everyone sees it, and its author is told.</p>
          <div className="ct-actions"><button className="ct-button ct-button-soft" type="button" disabled={busy || !spoken.trim()} onClick={() => void send(base, "PUT", { transcript: spoken.trim() }, "Transcript added. It shows on the post now.")}>Add transcript</button></div>
        </>}
        <label>Search keywords, one per line (staff only)<textarea value={keywords} onChange={event => setKeywords(event.target.value)} disabled={!canEdit} rows={6} /></label>
        <div className="ct-actions">
          <button className="ct-button ct-button-soft" type="button" disabled={busy || !canEdit} onClick={() => void send(base, "PUT", { keywords: keywordList() }, "Keywords saved.")}>Save keywords</button>
          <button className="ct-button ct-button-soft" type="button" disabled={busy || !canEdit || pending || Boolean(view.post.attemptsSpent)} onClick={() => void send(base + "/regenerate", "POST", { keywords: keywordList() }, "A new article is being written from the narration, post details and these keywords.")}>{view.post.littleMaterial ? "Write it anyway" : "Regenerate article"}</button>
        </div>
        {canEdit && !pending && (view.post.attemptsSpent ? <p className="ct-info" role="status">{view.post.attemptsSpent}</p>
          : view.post.littleMaterial && <p className="ct-info">This post has little material, so an article will probably fail and still cost money. {view.post.transcriptMissing ? "Add the words of the voice note first." : "Keywords help the writer choose its words, but they are not facts it can write from. You can write the article yourself below."}</p>)}
        <label>Article<textarea value={article} onChange={event => setArticle(event.target.value)} disabled={!canEdit} rows={14} /></label>
        <p className="ct-field-note">{words(article)} words{words(article) < 300 ? ", at least 300 needed" : ""}</p>
        <button className="ct-button" type="button" disabled={busy || !canEdit || words(article) < 300} onClick={() => void send(base, "PUT", { article: article.trim() }, "Article saved. The earlier version is kept below.")}>Save article</button>
        {issue && <p className="ct-error-text" role="alert">{issue}</p>}
        {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
        {!!view.attempts.length && <details><summary>AI attempts ({view.attempts.length})</summary><ol className="ct-moderation-history">{view.attempts.map(attempt => <li key={attempt.id}><strong>{attempt.written ? "Article written" : "No article"}</strong>, {new Date(attempt.createdAt).toLocaleString()} · {attempt.model} · about {cost(attempt.estimatedCostUsd)}</li>)}</ol></details>}
        {!!view.versions.length && <details><summary>Earlier versions ({view.versions.length})</summary><ol className="ct-moderation-history">{view.versions.map(version => <li key={version.id}><strong>{SOURCES[version.source] ?? version.source}</strong>{version.staff ? (version.source === "regenerated" ? ` at ${version.staff}’s request` : ` by ${version.staff}`) : ""}, {new Date(version.createdAt).toLocaleString()} · {words(version.article)} words{canEdit && <> · <button className="ct-text-button" type="button" onClick={() => { setArticle(version.article); setKeywords(version.keywords.join("\n")); }}>Load into editor</button></>}</li>)}</ol></details>}
      </>}
    </div>}
  </section>;
}
