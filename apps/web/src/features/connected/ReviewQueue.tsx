"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import RichText, { RichView } from "@/features/studio/RichText";
import { api, ApiError, errorText } from "./api";
import type { ReviewPost, ReviewQueueData } from "./contracts";
import { MediaTile } from "./Library";
import { postPath, safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";

export default function ReviewQueue() { return <AccountRequired><ReviewContent /></AccountRequired>; }
function ReviewContent() {
  const { session } = useSession();
  const enabled = session!.capabilities.editorialReview === true;
  const selected = useSearchParams().get("post");
  const queue = useResource<ReviewQueueData>(enabled ? "/api/admin/review" : null, session!.account.id);
  const detail = useResource<{ post: ReviewPost }>(enabled && selected ? "/api/admin/posts/" + encodeURIComponent(selected) : null, session!.account.id);
  const [receipt, setReceipt] = useState("");
  if (!enabled) return <div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div>;
  return <div className="ct-page ct-review-page"><header className="ct-heading"><div><span className="ct-eyebrow">Editorial review</span><h1>Human review and publication.</h1><p>Check the recording, permissions and supporting context before making a post public.</p></div><button className="ct-button ct-button-soft" onClick={queue.reload} disabled={queue.loading}>Refresh queue</button></header>
    {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
    {queue.error && <Problem message={queue.error} retry={queue.reload} />}
    <div className="ct-review-layout"><section className="ct-review-list"><h2>Posts to review</h2>{queue.loading && !queue.data ? <Loading text="Opening the review queue…" /> : queue.error ? null : !queue.data?.posts.length ? <p className="ct-muted">No posts are waiting in this queue.</p> : queue.data.posts.map(post => <Link key={post.id} href={"/review-queue/?post=" + encodeURIComponent(post.id)} className={"ct-thread-row" + (selected === post.id ? " selected" : "")}><strong>{post.author.displayName}</strong><span>{post.caption || "Post awaiting review"}</span><small>{post.place?.name} · {post.status.replaceAll("_", " ")}</small></Link>)}</section>
      <section className="ct-review-detail">{!selected ? <Empty title="Make the details count."><p>Choose a post to review its source recording and prepare the article.</p></Empty> : detail.loading && !detail.data ? <Loading text="Opening private review material…" /> : detail.error ? <Problem message={detail.error} retry={detail.reload} /> : detail.data ? <ReviewEditor key={detail.data.post.id + ":" + detail.data.post.version} post={detail.data.post} onChanged={message => { setReceipt(message); queue.reload(); detail.reload(); }} /> : null}</section>
    </div>
    {Boolean(queue.data?.reports.length) && <section className="ct-form-section"><h2>Reports awaiting attention</h2>{queue.data!.reports.map(report => <ReportDecision key={report.id} report={report} onChanged={queue.reload} />)}</section>}
    {Boolean(queue.data?.placeRequests.length) && <section className="ct-form-section"><h2>Place requests awaiting attention</h2>{queue.data!.placeRequests.map(place => <PlaceDecision key={place.id} place={place} onChanged={queue.reload} />)}</section>}
  </div>;
}

function ReviewEditor({ post, onChanged }: { post: ReviewPost; onChanged(message: string): void }) {
  const { session } = useSession();
  const [transcript, setTranscript] = useState(post.narration?.transcript ?? "");
  const [article, setArticle] = useState(post.article ?? "");
  const [facts, setFacts] = useState(false);
  const [rights, setRights] = useState(false);
  const [accuracy, setAccuracy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [removalReason, setRemovalReason] = useState("");
  const words = [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(article)].filter(segment => segment.isWordLike).length;
  async function remove() {
    if (busy || !removalReason.trim()) return;
    setBusy(true); setIssue("");
    try {
      await api("/api/admin/posts/" + encodeURIComponent(post.id) + "/remove", { method: "POST", csrfToken: session!.csrfToken, body: { version: post.version, reason: removalReason.trim() } });
      onChanged("The post was removed from public view.");
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function publish(event: FormEvent) {
    event.preventDefault();
    if (busy || !facts || !rights || !accuracy || !transcript.trim() || words < 300) return;
    setBusy(true); setIssue("");
    try {
      const result = await api<{ post: { id: string; status: string; version: number }; notificationId: string }>("/api/admin/posts/" + encodeURIComponent(post.id) + "/review", { method: "POST", csrfToken: session!.csrfToken, body: { version: post.version, transcript: transcript.trim(), article: article.trim(), factsChecked: facts, rightsReviewed: rights, transcriptChecked: accuracy } });
      if (result.post.status !== "published") throw new ApiError("Publication was not confirmed. Refresh the post to check its status.", 502);
      onChanged("Post published. A publication update is available in the account’s Activity.");
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div><header className="ct-review-post-heading"><h2>{post.author.displayName}</h2><p>{post.caption}</p><span className="ct-status">{post.status.replaceAll("_", " ")}</span>{post.status === "published" && <Link className="ct-text-link" href={postPath(post.id)}>Open published post ↗</Link>}</header>
    <div className="ct-review-media">{post.media.map(item => <MediaTile key={item.id} item={item} />)}</div>
    {safeMediaUrl(post.narration?.url) && <section className="ct-narration"><h2>Source recording</h2><p className="ct-field-note">{post.narrationVisibility === "private" ? "Private recording. Review access does not make playback public." : "Public playback will include its equivalent transcript."}</p><audio src={safeMediaUrl(post.narration?.url)} controls preload="none" /></section>}
    {post.privateContext && <details className="ct-context" open><summary>Private supporting context</summary><RichView value={post.privateContext} /></details>}
    {post.status !== "published" && post.status !== "removed" ? <form onSubmit={event => void publish(event)}><fieldset className="ct-form-fields" disabled={busy}><label className="ct-field">Accurate transcript<textarea rows={9} value={transcript} onChange={event => setTranscript(event.target.value)} maxLength={50000} required /></label><label className="ct-check"><input type="checkbox" checked={accuracy} onChange={event => setAccuracy(event.target.checked)} required /><span>I checked the transcript against the recording, including names and language.</span></label>
      <RichText label="Reviewed article" value={article} onChange={setArticle} maxLength={50000} /><p className="ct-field-note">{words} words · At least 300 useful, supported words are required. Do not invent details to reach the minimum.</p>
      <label className="ct-check"><input type="checkbox" checked={facts} onChange={event => setFacts(event.target.checked)} required /><span>I checked the article against the source material and removed unsupported claims.</span></label><label className="ct-check"><input type="checkbox" checked={rights} onChange={event => setRights(event.target.checked)} required /><span>I reviewed the media rights and permission information.</span></label><button className="ct-button" type="submit" disabled={busy || !facts || !rights || !accuracy || words < 300 || !transcript.trim()}>{busy ? "Publishing reviewed post…" : "Publish reviewed post"}</button><p className="ct-field-note">This records a human-reviewed article. It does not claim automatic transcription or AI generation.</p></fieldset></form> : post.article && <section><h3>Reviewed article</h3><RichView value={post.article} /></section>}
    {post.status !== "removed" && <details className="ct-context"><summary>Remove this post</summary><p>Remove the post from public view and disable its attached offerings. Record the reason for this decision.</p><label className="ct-field">Removal reason<textarea rows={3} maxLength={2000} value={removalReason} onChange={event => setRemovalReason(event.target.value)} disabled={busy} /></label><button type="button" className="ct-button ct-button-soft" disabled={busy || !removalReason.trim()} onClick={() => void remove()}>Remove post</button></details>}
    {issue && <Problem message={issue} />}
  </div>;
}

function ReportDecision({ report, onChanged }: { report: ReviewQueueData["reports"][number]; onChanged(): void }) {
  const { session } = useSession();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function resolve(resolution: "resolved" | "dismissed") {
    if (busy || !note.trim()) return;
    setBusy(true); setIssue("");
    try { await api("/api/admin/reports/" + encodeURIComponent(report.id) + "/resolve", { method: "POST", csrfToken: session!.csrfToken, body: { resolution, note: note.trim() } }); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <article className="ct-review-note"><strong>{report.reason.replaceAll("_", " ")}</strong><p>{report.details}</p><Link className="ct-text-link" href={"/review-queue/?post=" + encodeURIComponent(report.postId)}>Open reported post</Link><label className="ct-field">Review note<textarea rows={3} value={note} onChange={event => setNote(event.target.value)} maxLength={3000} disabled={busy} /></label><div className="ct-actions"><button className="ct-button ct-button-soft" type="button" disabled={busy || !note.trim()} onClick={() => void resolve("resolved")}>Mark resolved</button><button className="ct-text-button" type="button" disabled={busy || !note.trim()} onClick={() => void resolve("dismissed")}>Dismiss report</button></div>{issue && <Problem message={issue} />}</article>;
}

function PlaceDecision({ place, onChanged }: { place: ReviewQueueData["placeRequests"][number]; onChanged(): void }) {
  const { session } = useSession();
  const [kind, setKind] = useState("locality");
  const [evidence, setEvidence] = useState("");
  const [source, setSource] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function approve(event: FormEvent) {
    event.preventDefault();
    if (busy || !confirmed || evidence.trim().length < 20) return;
    setBusy(true); setIssue("");
    try { await api("/api/admin/place-requests/" + encodeURIComponent(place.id) + "/approve", { method: "POST", csrfToken: session!.csrfToken, body: { confirmedFine: true, kind, evidence: evidence.trim(), ...(source.trim() ? { sourceUrl: source.trim() } : {}) } }); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <details className="ct-context"><summary>{place.name} · {place.parentName} · {place.countryCode}</summary><form onSubmit={event => void approve(event)}><fieldset className="ct-form-fields" disabled={busy}><label className="ct-field">Locality type<select value={kind} onChange={event => setKind(event.target.value)}>{["town", "village", "hamlet", "suburb", "neighbourhood", "locality"].map(value => <option key={value} value={value}>{value}</option>)}</select></label><label className="ct-field">Evidence used to verify this place<textarea value={evidence} onChange={event => setEvidence(event.target.value)} rows={4} minLength={20} maxLength={3000} required /></label><label className="ct-field">Source URL <span className="ct-optional">Optional · HTTPS</span><input type="url" pattern="https://.*" value={source} onChange={event => setSource(event.target.value)} /></label><label className="ct-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required /><span>I verified this is a genuine fine locality, not a country, region or broad city.</span></label><button className="ct-button ct-button-soft" type="submit" disabled={busy || !confirmed || evidence.trim().length < 20}>{busy ? "Approving…" : "Approve place"}</button>{issue && <Problem message={issue} />}</fieldset></form></details>;
}
