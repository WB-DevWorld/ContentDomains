"use client";
import { commentIsKept, keepComment, takeComment } from "./comment-draft";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, api, errorText } from "./api";
import { orderComments, reportReasons, type Comment } from "./comment-model";
import type { Page } from "./contracts";
import { MentionPicker } from "./MentionPicker";
import { MAX_MENTIONS, mentionBeingTyped, mentionParts, mentionsFull, withMention } from "./mentions";
import { keyQuery, postPath, profilePath, signInPath } from "./mode";
import { GuestCreate } from "./guest-prompt";
import { useResource } from "./resource";
import { postCommentsPath } from "./page-paths";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { ModerationPanel } from "./StaffModeration";
import "./v10-social.css";
import "./v10-account.css";
import { useFocusReturn } from "./focus-return";

const COMMENT_DELETED = "matlao:comment-deleted";
/** Deleted on this page. An answer the server gave just before the deletion can still arrive after it. */
const deletedHere = new Set<string>();
type CommentNode = { comment: Comment; replies: CommentNode[] };

/** Threads for display: replies sit under the comment they answer (at most three levels). */
function commentTree(comments: Comment[]): CommentNode[] {
  const nodes = new Map(comments.map(comment => [comment.id, { comment, replies: [] as CommentNode[] }]));
  const roots: CommentNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.comment.parentId ? nodes.get(node.comment.parentId) : undefined;
    if (parent && parent !== node) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

function initialsOf(name: string) {
  return name.split(/\s+/u).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "—";
}

/** The post's conversation, laid out like v10's Discussion: threads, inline Reply · Report, composer below. */
export function Discussion({ postId, linkKey, authorId }: { postId: string; linkKey?: string; authorId?: string }) {
  const { session, status } = useSession();
  const here = postPath(postId, linkKey) + "#comments";
  const resource = useResource<Page<Comment>>(postCommentsPath(postId, linkKey), session?.account.id ?? "guest");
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
  const [typing, setTyping] = useState<{ start: number; query: string } | null>(null);
  // A comment refused because the session ended is kept in this tab until it can be posted.
  const [kept, setKept] = useState(false);
  const accountId = session?.account.id;
  useEffect(() => {
    if (!accountId) { setKept(commentIsKept(postId)); return; }
    setKept(false);
    const draft = takeComment<Comment>(postId, accountId);
    if (draft) { setBody(current => current || draft.body); setReplyTo(current => current ?? draft.replyTo); }
  }, [postId, accountId]);
  const seen = new Set<string>();
  const comments = orderComments([...(resource.data?.items ?? []), ...extra].filter(item => !seen.has(item.id) && Boolean(seen.add(item.id)))
    .map(item => deletedHere.has(item.id) && item.message !== null ? { ...item, message: null, status: "deleted" } : item));
  const nextCursor = cursor === undefined ? resource.data?.nextCursor : cursor;
  // Loaded pages stay through a refresh of the same post (M-076); another post starts again.
  useEffect(() => { setExtra([]); setCursor(undefined); setPosted(""); }, [postId, linkKey]);
  /** Puts the chosen @handle in the comment and returns to it. */
  function mention(handle: string) {
    if (!typing) return;
    const next = withMention(body, typing.start, typing.start + typing.query.length + 1, handle);
    if (next.text.length > 3000) { setTyping(null); editor.current?.focus(); return; }
    setBody(next.text); setTyping(null);
    requestAnimationFrame(() => { editor.current?.focus(); editor.current?.setSelectionRange(next.caret, next.caret); });
  }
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
      const created = (await api("/api/posts/" + encodeURIComponent(postId) + "/comments" + keyQuery(linkKey), { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } })) as { comment?: Comment } | undefined;
      // Show the new comment even when it falls beyond the pages loaded so far.
      const comment = created?.comment;
      if (comment?.id) setExtra(previous => [...previous.filter(item => item.id !== comment.id), comment]);
      setPosted(replyTo ? "Your reply is posted." : "Your comment is posted.");
      setBody(""); setTyping(null); setReplyTo(null); request.current = null;
      window.dispatchEvent(new CustomEvent("matlao:comment", { detail: { scope: viewerScope(session), postId } }));
      resource.reload();
    } catch (error) {
      setIssue(errorText(error));
      if (error instanceof ApiError && error.status === 401) setKept(keepComment(postId, { account: session.account.id, body, replyTo }));
    }
    finally { setBusy(false); }
  }
  /** The reload covers the first page only; a comment loaded after it is marked here. */
  function markGone(id: string, status: string) {
    setExtra(previous => previous.map(item => item.id === id ? { ...item, message: null, status } : item));
    changed();
  }
  // Confirming who it is before a deletion can read the page again (M-219), so the conversation that is
  // shown now marks the comment, not the one in which "Remove" was pressed.
  const gone = useRef(markGone);
  gone.current = markGone;
  useEffect(() => {
    const deleted = (event: Event) => { const id: unknown = (event as CustomEvent<unknown>).detail; if (typeof id === "string") gone.current(id, "deleted"); };
    window.addEventListener(COMMENT_DELETED, deleted);
    // One deleted in the moment before this conversation listened.
    if (deletedHere.size) setExtra(previous => [...previous]);
    return () => window.removeEventListener(COMMENT_DELETED, deleted);
  }, []);
  function changed() {
    if (session) window.dispatchEvent(new CustomEvent("matlao:comment", { detail: { scope: viewerScope(session), postId } }));
    resource.reload();
  }
  function note(comment: Comment) {
    const gone = !comment.message;
    const own = Boolean(session && comment.author.id === session.account.id);
    return <div className={"ma-note" + (comment.parentId ? " ma-note-reply" : "")}>
      <span className="ma-note-initial" aria-hidden="true">{gone ? "—" : initialsOf(comment.author.displayName)}</span>
      <div className="ma-note-body">
        {gone ? <p className="ma-note-removed">{comment.status === "deleted" ? "Deleted by its author." : comment.status === "deactivated" ? "From a deactivated account." : "Comment removed."}</p> : <>
          <div className="ma-note-head"><strong>{comment.author.displayName}</strong>{authorId && comment.author.id === authorId && <span>Original poster</span>}</div>
          <p>{comment.replyTo && <strong>@{comment.replyTo.displayName} </strong>}{mentionParts(comment.message ?? "", comment.mentions).map((part, index) => part.accountId ? <Link key={index} className="ma-mention" href={profilePath(part.accountId)}>{part.text}</Link> : part.text)}</p>
          <div className="ma-note-actions">
            {session ? <button type="button" onClick={() => { setReplyTo(comment); setPosted(""); editor.current?.focus(); }}>Reply<span className="ma-social-sr"> to {comment.author.displayName}</span></button>
              : status !== "loading" && <a href={signInPath(here)}>Reply<span className="ma-social-sr"> to {comment.author.displayName}</span></a>}
            {session && comment.author.id !== session.account.id && <ReportMember kind="comment" id={comment.id} linkKey={linkKey} label="Report" title={"Report " + comment.author.displayName + "’s comment"} />}
            {session && comment.author.id === session.account.id && <DeleteComment commentId={comment.id} />}
            <ModerationPanel compact kind="comment" id={comment.id} onChanged={resource.reload} />
          </div>
        </>}
        {gone && <ModerationPanel compact kind="comment" id={comment.id} onChanged={resource.reload} />}
      </div>
    </div>;
  }
  function thread(nodes: CommentNode[], nested = false) {
    return <ul className={nested ? "ma-replies" : "ma-threads"}>{nodes.map(node => <li key={node.comment.id}>{note(node.comment)}{node.replies.length > 0 && thread(node.replies, true)}</li>)}</ul>;
  }
  return <section className="ma-discussion" id="comments" aria-label="Comments">
    {resource.loading && !resource.data ? <Loading text="Opening comments…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !comments.length ? <p className="ma-no-discussion">Start a conversation about this post.</p> : thread(commentTree(comments))}
    {nextCursor && <button type="button" className="ma-page-more" disabled={loadingMore} onClick={() => void more()}>{loadingMore ? "Opening comments…" : "Show more comments"}</button>}
    {session ? <form onSubmit={event => void submit(event)} className="ma-comment-compose" onKeyDown={event => { if (event.key === "Escape" && typing) { setTyping(null); editor.current?.focus(); } }}>
      {replyTo && <div className="ma-reply-target">Replying to {replyTo.author.displayName}<button type="button" onClick={() => { setReplyTo(null); editor.current?.focus(); }}>Cancel reply</button></div>}
      <label className="ma-comment-field"><span className="ma-social-sr">{replyTo ? "Write a reply" : "Write a comment"}</span><textarea ref={editor} rows={2} maxLength={3000} value={body} placeholder={replyTo ? "Write a reply…" : "Add a comment…"} onChange={event => { setBody(event.target.value); setPosted(""); setTyping(mentionBeingTyped(event.target.value, event.target.selectionStart)); }} required disabled={busy} /></label>
      {typing && !busy && (mentionsFull(body, typing) ? <p className="ma-mention-full" role="status">A comment can mention up to {MAX_MENTIONS} people.</p> : <MentionPicker query={typing.query} onPick={mention} />)}
      <div className="ma-compose-foot"><small>Be kind. Comments are public on public posts. Type @ to mention someone.</small><button className="ma-post-comment" type="submit" disabled={busy || !body.trim()}>{busy ? "Posting…" : replyTo ? "Post reply" : "Post comment"}</button></div>
      {issue ? <Problem message={issue} /> : <span className={posted ? "ma-social-feedback" : "ma-social-sr"} role="status" aria-live="polite">{posted}</span>}
    </form> : status !== "loading" && <>
      {kept && <p className="ma-social-feedback" role="status">Your comment is not posted yet. Sign in and it will be here for you to send.</p>}
      <a className="ma-follow ct-comment-signin" href={signInPath(here)}>{replyTo ? "Sign in to reply" : "Sign in to comment"}</a>
      {status === "guest" && <GuestCreate to={here} />}
    </>}
  </section>;
}

/**
 * v10's inline report (ReportButton): the reasons open in place under the control, never
 * as a popup. `send` makes the request; the receipt then replaces the control.
 */
export function InlineReport({ label, title, intro, ariaLabel, signInHref, maxDetails = 1200, receiptText, send, startOpen = false }: {
  label: string; title: string; intro?: string; ariaLabel?: string; signInHref?: string; maxDetails?: number; receiptText?: string; startOpen?: boolean;
  send: (value: { reason: string; details: string }) => Promise<void>;
}) {
  const { session, status } = useSession();
  const fieldsId = useId();
  const [open, setOpen] = useState(startOpen);
  const { trigger, close } = useFocusReturn(setOpen);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState(false);
  if (receipt) return <span className="ac-receipt" role="status">{receiptText ?? "Report received"} · <Link href="/activity/?tab=reports">View receipt</Link></span>;
  if (!session) return status !== "loading" && signInHref ? <div className="ac-report"><a className="ac-sub" href={signInHref} aria-label={"Sign in to " + title.charAt(0).toLowerCase() + title.slice(1)}>{label}</a></div> : null;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason || busy) return;
    setBusy(true); setIssue("");
    try { await send({ reason, details: details.trim() }); setReceipt(true); setOpen(false); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ac-report">
    <button ref={trigger} type="button" className="ac-sub" aria-expanded={open} aria-controls={fieldsId} aria-label={ariaLabel ?? title} onClick={() => { setIssue(""); setOpen(value => !value); }}>{label}</button>
    {open && <form id={fieldsId} className="ac-report-fields" onSubmit={event => void submit(event)} onKeyDown={event => { if (event.key === "Escape" && !busy) close(); }}>
      <strong>{title}</strong>
      {intro && <small>{intro}</small>}
      <label>Reason<select value={reason} onChange={event => setReason(event.target.value)} required disabled={busy} autoFocus><option value="">Choose a reason</option>{reportReasons.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</select></label>
      <label>Additional details (optional)<textarea rows={2} maxLength={maxDetails} value={details} onChange={event => setDetails(event.target.value)} disabled={busy} /></label>
      <div className="ac-chips">
        <button className="ac-button" type="submit" disabled={busy || !reason}>{busy ? "Sending…" : "Submit report"}</button>
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
      </div>
      {issue && <Problem message={issue} />}
    </form>}
  </div>;
}

export function ReportPost({ postId, attachmentId, label = "Report this post", returnTo, linkKey }: { postId: string; attachmentId?: string; label?: string; returnTo?: string; linkKey?: string }) {
  const { session } = useSession();
  const request = useRef<{ payload: string; id: string } | null>(null);
  return <InlineReport label={attachmentId ? "Report" : label} title={label} signInHref={signInPath(returnTo ?? postPath(postId))}
    intro={attachmentId ? "Tell us what is wrong with this service on the post. Matlao staff will look at the service, the post and your reasons." : "Tell us what needs a closer look."}
    send={async value => {
      if (!session) return;
      const body = { ...value, ...(attachmentId ? { attachmentId } : {}) };
      const payload = JSON.stringify(body);
      if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
      await api("/api/posts/" + encodeURIComponent(postId) + "/reports" + keyQuery(linkKey), { method: "POST", csrfToken: session.csrfToken, body: { ...body, clientRequestId: request.current.id } });
      request.current = null;
    }} />;
}

/**
 * Report someone else's comment or profile (launch checklist 2.3). Staff see the
 * reason in Moderation; the reporter is told when it has been reviewed.
 */
export function ReportMember({ kind, id, label, title, startOpen, linkKey }: { kind: "comment" | "profile"; id: string; label: string; title: string; startOpen?: boolean; linkKey?: string }) {
  const { session } = useSession();
  return <InlineReport startOpen={startOpen} label={label} title={title} maxDetails={2000} signInHref={kind === "profile" ? signInPath(profilePath(id)) : undefined}
    intro={kind === "comment" ? "Matlao staff will read it with the post around it." : "Matlao staff will look at the name, photo and bio."}
    send={async value => { if (session) await api(reportMemberPath(kind, id) + keyQuery(linkKey), { method: "POST", csrfToken: session.csrfToken, body: value }); }} />;
}

export function reportMemberPath(kind: "comment" | "profile", id: string) {
  return (kind === "comment" ? "/api/comments/" : "/api/accounts/") + encodeURIComponent(id) + "/reports";
}

/** The author deletes their own comment; replies keep their place under "Deleted by its author". */
export function DeleteComment({ commentId }: { commentId: string }) {
  const { session } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!session) return null;
  async function remove() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api("/api/comments/" + encodeURIComponent(commentId), { method: "DELETE", csrfToken: session.csrfToken }); deletedHere.add(commentId); setConfirming(false); window.dispatchEvent(new CustomEvent(COMMENT_DELETED, { detail: commentId })); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (!confirming) return <button type="button" onClick={() => setConfirming(true)}>Remove<span className="ma-social-sr"> your comment</span></button>;
  return <span className="ct-comment-confirm" role="group" aria-label="Remove your comment"><span>Remove this comment?</span><button type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Removing…" : "Remove"}</button><button type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep it</button>{issue && <Problem message={issue} />}</span>;
}
