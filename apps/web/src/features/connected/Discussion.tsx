"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { orderComments, reportReasons, type Comment } from "./comment-model";
import type { Page } from "./contracts";
import { postPath, profilePath, signInPath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { ModerationPanel } from "./Moderation";

export function Discussion({ postId, linkKey }: { postId: string; linkKey?: string }) {
  const { session, status } = useSession();
  const resource = useResource<Page<Comment>>("/api/posts/" + encodeURIComponent(postId) + "/comments?limit=50" + (linkKey ? "&key=" + encodeURIComponent(linkKey) : ""), session?.account.id ?? "guest");
  const [extra, setExtra] = useState<Comment[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [posted, setPosted] = useState("");
  const seen = new Set<string>();
  const comments = orderComments([...(resource.data?.items ?? []), ...extra].filter(item => !seen.has(item.id) && Boolean(seen.add(item.id))));
  const nextCursor = cursor === undefined ? resource.data?.nextCursor : cursor;
  // Loaded pages stay through a refresh of the same post (M-076); another post starts again.
  useEffect(() => { setExtra([]); setCursor(undefined); setPosted(""); }, [postId, linkKey]);
  async function more() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true); setIssue("");
    try {
      const result = await api<Page<Comment>>("/api/posts/" + encodeURIComponent(postId) + "/comments?limit=50&cursor=" + encodeURIComponent(nextCursor) + (linkKey ? "&key=" + encodeURIComponent(linkKey) : ""));
      setExtra(previous => [...previous, ...result.items]); setCursor(result.nextCursor ?? null);
    } catch (error) { setIssue(errorText(error)); }
    finally { setLoadingMore(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session || !body.trim() || busy) return;
    const value = { message: body.trim(), ...(replyTo ? { parentId: replyTo.id } : {}) };
    const encoded = JSON.stringify(value);
    if (request.current?.payload !== encoded) request.current = { payload: encoded, id: crypto.randomUUID() };
    setBusy(true); setIssue(""); setPosted("");
    try {
      const created = (await api("/api/posts/" + encodeURIComponent(postId) + "/comments", { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } })) as { comment?: Comment } | undefined;
      // Show the new comment even when it falls beyond the pages loaded so far.
      const comment = created?.comment;
      if (comment?.id) setExtra(previous => [...previous.filter(item => item.id !== comment.id), comment]);
      setPosted(replyTo ? "Your reply is posted." : "Your comment is posted.");
      setBody(""); setReplyTo(null); request.current = null;
      window.dispatchEvent(new CustomEvent("matlao:comment", { detail: { scope: viewerScope(session), postId } }));
      resource.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-discussion" id="comments"><div className="ct-section-heading"><h2>Join the conversation</h2><button type="button" className="ct-text-button" disabled={resource.loading} onClick={resource.reload}>Refresh</button></div>
    {resource.loading && !resource.data ? <Loading text="Opening comments…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !comments.length ? <p className="ct-muted">Be the first to share a thought.</p> : <div className="ct-comments">{comments.map(comment => <article key={comment.id} className="ct-comment" data-depth={comment.depth}><strong>{comment.author.displayName}</strong>{comment.replyTo && <span className="ct-replying-label">Replying to {comment.replyTo.displayName}</span>}<p className={comment.message ? undefined : "ct-comment-gone"}>{comment.message || (comment.status === "deleted" ? "Deleted by its author." : "This comment has been removed.")}</p>{session && comment.message && <button className="ct-text-button" type="button" onClick={() => { setReplyTo(comment); editor.current?.focus(); }}>Reply</button>}{session && comment.message && comment.author.id !== session.account.id && <ReportMember kind="comment" id={comment.id} label="Report" title={"Report " + comment.author.displayName + "’s comment"} />}{session && comment.message && comment.author.id === session.account.id && <DeleteComment commentId={comment.id} onDeleted={() => { window.dispatchEvent(new CustomEvent("matlao:comment", { detail: { scope: viewerScope(session), postId } })); resource.reload(); }} />}<ModerationPanel kind="comment" id={comment.id} onChanged={resource.reload} /></article>)}</div>}
    {nextCursor && <button type="button" className="ct-text-button" disabled={loadingMore} onClick={() => void more()}>{loadingMore ? "Opening comments…" : "More comments"}</button>}
    {issue && <Problem message={issue} />}
    <p className="ct-field-note" role="status" aria-live="polite">{posted}</p>
    {session ? <form onSubmit={event => void submit(event)} className="ct-comment-form">{replyTo && <div className="ct-reply-target"><span>Replying to {replyTo.author.displayName}</span><button type="button" className="ct-text-button" onClick={() => setReplyTo(null)}>Cancel reply</button></div>}<label className="ct-field">{replyTo ? "Your reply" : "Your comment"}<textarea ref={editor} rows={3} maxLength={3000} value={body} onChange={event => setBody(event.target.value)} required disabled={busy} /></label><button className="ct-button" type="submit" disabled={busy || !body.trim()}>{busy ? "Posting…" : replyTo ? "Post reply" : "Post comment"}</button></form> : status !== "loading" && <p className="ct-muted"><a className="ct-text-link" href={signInPath(postPath(postId))}>Sign in</a> to join the conversation.</p>}
  </section>;
}

export function ReportPost({ postId, attachmentId, label = "Report this post" }: { postId: string; attachmentId?: string; label?: string }) {
  const { session, status } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || !reason || busy) return;
    const value = { reason, details: details.trim(), ...(attachmentId ? { attachmentId } : {}) };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    try {
      const result = await api<{ report: { id: string; status: string } }>("/api/posts/" + encodeURIComponent(postId) + "/reports", { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      setReceipt("Your report was received for review. Reference: " + result.report.id); dialog.current?.close();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-report-area">{session ? <button className="ct-text-button" type="button" onClick={() => dialog.current?.showModal()}>{label}</button> : status !== "loading" && <a className="ct-text-link" href={signInPath(postPath(postId))}>{label}</a>}{receipt && <p className="ct-success-text" role="status">{receipt}</p>}
    <dialog ref={dialog} className="ct-dialog" aria-labelledby={headingId} onCancel={event => { if (busy) event.preventDefault(); }}><form onSubmit={event => void send(event)}><h2 id={headingId}>{label}</h2><p>{attachmentId ? "Tell us what is wrong with this service on the post. Matlao staff will look at the service, the post and your reasons." : "Tell us what needs a closer look."}</p><label className="ct-field">Reason<select value={reason} onChange={event => setReason(event.target.value)} required disabled={busy}><option value="">Choose a reason</option>{reportReasons.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label><label className="ct-field">More details <span className="ct-optional">Optional</span><textarea rows={4} maxLength={1200} value={details} onChange={event => setDetails(event.target.value)} disabled={busy} /></label>{issue && <Problem message={issue} />}<div className="ct-actions"><button className="ct-button" disabled={busy || !reason} type="submit">{busy ? "Sending report…" : "Send report"}</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button></div></form></dialog>
  </div>;
}

/**
 * Report someone else's comment or profile (launch checklist 2.3). Staff see the
 * reason in Moderation; the reporter is told when it has been reviewed.
 */
export function ReportMember({ kind, id, label, title }: { kind: "comment" | "profile"; id: string; label: string; title: string }) {
  const { session, status } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || !reason || busy) return;
    setBusy(true); setIssue("");
    try {
      await api(reportMemberPath(kind, id), { method: "POST", csrfToken: session.csrfToken, body: { reason, details: details.trim() } });
      setReceipt("Report received. We will let you know when it has been reviewed."); dialog.current?.close();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (receipt) return <p className="ct-success-text" role="status">{receipt}</p>;
  return <div className="ct-report-area">{session ? <button className="ct-text-button" type="button" aria-label={title} onClick={() => dialog.current?.showModal()}>{label}</button> : status !== "loading" && kind === "profile" && <a className="ct-text-link" href={signInPath(profilePath(id))}>{label}</a>}
    <dialog ref={dialog} className="ct-dialog" aria-labelledby={headingId} onCancel={event => { if (busy) event.preventDefault(); }}><form onSubmit={event => void send(event)}><h2 id={headingId}>{title}</h2><p>{kind === "comment" ? "Tell us what is wrong with this comment. Matlao staff will read it with the post around it." : "Tell us what is wrong with this profile. Matlao staff will look at the name, photo and bio."}</p><label className="ct-field">Reason<select value={reason} onChange={event => setReason(event.target.value)} required disabled={busy}><option value="">Choose a reason</option>{reportReasons.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</select></label><label className="ct-field">More details <span className="ct-optional">Optional</span><textarea rows={4} maxLength={2000} value={details} onChange={event => setDetails(event.target.value)} disabled={busy} /></label>{issue && <Problem message={issue} />}<div className="ct-actions"><button className="ct-button" disabled={busy || !reason} type="submit">{busy ? "Sending report…" : "Send report"}</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button></div></form></dialog>
  </div>;
}

export function reportMemberPath(kind: "comment" | "profile", id: string) {
  return (kind === "comment" ? "/api/comments/" : "/api/accounts/") + encodeURIComponent(id) + "/reports";
}

/** The author deletes their own comment; replies keep their place under "Deleted by its author". */
export function DeleteComment({ commentId, onDeleted }: { commentId: string; onDeleted: () => void }) {
  const { session } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!session) return null;
  async function remove() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api("/api/comments/" + encodeURIComponent(commentId), { method: "DELETE", csrfToken: session.csrfToken }); setConfirming(false); onDeleted(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (!confirming) return <button className="ct-text-button" type="button" onClick={() => setConfirming(true)}>Delete</button>;
  return <span className="ct-comment-confirm" role="group" aria-label="Delete your comment"><span>Delete this comment?</span><button className="ct-text-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete"}</button><button className="ct-text-button" type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>{issue && <Problem message={issue} />}</span>;
}
