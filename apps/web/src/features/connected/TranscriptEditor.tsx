"use client";
import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError, errorText } from "./api";
import { narrationPlaybackProps } from "./audio-guard";
import type { Post } from "./contracts";
import { useFocusReturn } from "./focus-return";
import { safeMediaUrl } from "./mode";
import { publicDay } from "./public-day";
import { useResource } from "./resource";
import { useSession } from "./session";
import { canStartAgain, TRANSCRIPT_LIMIT, writtenByNote } from "./transcript-state";
import "./transcript.css";

type Version = { id: string; writtenBy: "ai" | "creator" | "matlao"; transcript: string; createdAt: string | null };
type Words = { mark: string; transcript: string; original: Version | null; versions: Version[] };
const WRITER: Record<Version["writtenBy"], string> = { ai: "Written by the AI", creator: "Corrected by you", matlao: "Updated by Matlao" };

/**
 * For the creator, on their own post (M-233): correct the words of the voice note, and ask for a new
 * article when the one on the post was written before the correction. Nothing is rewritten by itself.
 */
export function CreatorWords({ post, onSaved }: { post: Post; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [saved, setSaved] = useState(false);
  if (!post.narration || post.status !== "published") return null;
  const has = Boolean(post.narration.transcript?.trim());
  const note = writtenByNote(post.words, publicDay);
  return <div className="tr-own">
    {!open ? <>
      {has && note && <p className="ct-field-note">{note}</p>}
      <button ref={trigger} type="button" className="ct-text-button" onClick={() => { setSaved(false); setOpen(true); }}>{has ? "Correct the transcript" : "Write the transcript yourself"}</button>
    </> : <TranscriptForm post={post} onCancel={close} onSaved={() => { setSaved(true); close(); onSaved(); }} />}
    {/* Always on the page, so that a screen reader hears what is put in it. */}
    <p className="ct-success-text tr-saved" role="status">{saved && !open ? "Saved. " + (post.narrationVisibility === "private" ? "Only you can read it." : "Everyone now reads your version.") : ""}</p>
    {!open && <ArticleOffer post={post} onAsked={onSaved} />}
  </div>;
}

function TranscriptForm({ post, onCancel, onSaved }: { post: Post; onCancel: () => void; onSaved: () => void }) {
  const { session } = useSession();
  const id = useId();
  const path = "/api/posts/" + encodeURIComponent(post.id) + "/transcript";
  const words = useResource<Words>(path, session?.account.id);
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const loaded = Boolean(words.data);
  useEffect(() => { if (loaded) field.current?.focus(); }, [loaded]);
  const text = typed ?? words.data?.transcript ?? "";
  const original = words.data?.original;
  const audio = safeMediaUrl(post.narration?.url);
  async function save() {
    if (!session || !words.data || busy) return;
    // Unchanged words are sent too: saving them says that the creator agrees with them.
    setBusy(true); setIssue("");
    try {
      await api(path, { method: "PATCH", csrfToken: session.csrfToken, body: { mark: words.data.mark, transcript: text.trim() } });
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // The typed words stay; the newer ones are listed below.
        setTyped(text); words.reload();
        setIssue("The transcript changed while you were writing. Your text is still here: save again to use it, or compare it with the newest version below.");
      } else setIssue(errorText(error));
    } finally { setBusy(false); }
  }
  return <form className="tr-form" aria-labelledby={id + "-title"} onSubmit={event => { event.preventDefault(); void save(); }}>
    <h3 id={id + "-title"}>Correct the transcript</h3>
    <p className="ct-field-note">Listen and change whatever was misheard. {post.narrationVisibility === "private" ? "Only you can read it." : "Everyone reads your version."} Your recording stays as it is.</p>
    {audio && <audio className="tr-audio" aria-label="Your recording" src={audio} controls preload="none" {...narrationPlaybackProps} />}
    {words.error ? <p className="ct-error-text" role="alert">{words.error} <button type="button" className="ct-text-button" onClick={words.reload}>Try again</button></p>
      : !words.data ? <p className="ct-muted" role="status">Opening the transcript…</p>
      : <>
        <label className="ct-field">Transcript<textarea ref={field} rows={10} maxLength={TRANSCRIPT_LIMIT} value={text} onChange={event => setTyped(event.target.value)} /></label>
        {canStartAgain(text, original?.transcript) && <button type="button" className="ct-text-button" onClick={() => { setTyped(original!.transcript); field.current?.focus(); }}>{text.trim() ? "Go back to the AI’s words" : "Use the AI’s words"}</button>}
        {words.data.versions.length > 0 && <details className="ct-context"><summary>Earlier versions <span>Only you see these</span></summary>
          <ol className="tr-versions">{words.data.versions.map(version => <li key={version.id}><strong>{WRITER[version.writtenBy]}</strong>{version.createdAt && <small>{when(version.createdAt)}</small>}<p className="ct-preserve-text">{version.transcript}</p></li>)}</ol>
        </details>}
      </>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || !loaded || !text.trim()}>{busy ? "Saving…" : "Save transcript"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onCancel}>Cancel</button></div>
  </form>;
}

const when = (date: string) => new Date(date).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function ArticleOffer({ post, onAsked }: { post: Post; onAsked: () => void }) {
  const { session } = useSession();
  const [confirming, setConfirming] = useState(false);
  const { trigger, close } = useFocusReturn(setConfirming);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [sent, setSent] = useState(false);
  const message = useRef<HTMLParagraphElement>(null);
  // The pressed button goes away both times: the keyboard goes on at the words in its place.
  useEffect(() => { if (confirming || sent) message.current?.focus(); }, [confirming, sent]);
  const words = post.words;
  async function ask() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      await api("/api/posts/" + encodeURIComponent(post.id) + "/article/rewrite", { method: "POST", csrfToken: session.csrfToken, body: { version: post.version } });
      setConfirming(false); setSent(true); onAsked();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  // The post, read again, says how it goes on. When that read fails it is asked for again.
  useEffect(() => { setSent(false); }, [post]);
  useEffect(() => {
    if (!sent) return;
    const timer = setInterval(() => { if (!document.hidden) onAsked(); }, 15000);
    return () => clearInterval(timer);
  }, [sent, onAsked]);
  if (sent || words?.articleRewriting) return <p ref={message} tabIndex={-1} className="ct-info" role="status">A new article is being written from your corrected words. The current one stays until it is ready, and we’ll let you know.</p>;
  if (!words?.articleBehind) return null;
  return <div className="ct-info tr-offer">
    {!confirming ? <>
      <p>{words.articleRewriteFailed ? "We could not write a new article, so yours is unchanged. Trying again uses nothing more of your month." : "Your article was written before you corrected these words. It has not changed."}</p>
      <button ref={trigger} type="button" className="ct-button ct-button-soft" onClick={() => setConfirming(true)}>{words.articleRewriteFailed ? "Try again" : "Write the article again"}</button>
    </> : <>
      <p ref={message} tabIndex={-1}><strong>Replace your article with a new one?</strong> The AI writes it from your corrected words. It replaces everything in the current article{post.articleEditedAt ? ", including your own changes" : ""}{words.articleRewriteFailed ? "." : ", and counts as one of your AI-written articles this month."}</p>
      <div className="ct-actions"><button type="button" className="ct-button" disabled={busy} onClick={() => void ask()}>{busy ? "Asking…" : "Write a new article"}</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => { setIssue(""); close(); }}>Keep this article</button></div>
    </>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}
