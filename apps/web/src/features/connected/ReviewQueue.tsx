"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Activity, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import RichText, { RichView } from "@/features/studio/RichText";
import { api, ApiError, errorText } from "./api";
import type { Place, PlaceSearch, ReviewPost, ReviewQueueData } from "./contracts";
import { MediaTile } from "./Library";
import { narrationPlaybackProps } from "./audio-guard";
import { postPath, safeMediaUrl } from "./mode";
import { AccountRequired, useSession } from "./session";
import { sessionWorkEpoch } from "./session-recovery";
import { acceptReviewVersion, createReviewActionController, createReviewDraft, reviewAuthorityKey, reviewVersionMatches } from "./review-recovery";
import { Empty, Loading, Problem } from "./Shell";

export default function ReviewQueue() { return <AccountRequired preserveOnExpiry><ReviewContent /></AccountRequired>; }

/** Keep an editor mounted, but hidden, until its private source has been read with current authority. */
function useReviewResource<T>(path: string | null) {
  const { session, status } = useSession();
  const authority = reviewAuthorityKey(session, status, sessionWorkEpoch());
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ path: string | null; authority: string | null; data: T | null; loading: boolean; error: string }>({ path, authority: null, data: null, loading: Boolean(path), error: "" });
  const reload = useCallback(() => {
    setState(previous => ({ ...previous, authority: null, loading: true, error: "" }));
    setRevision(value => value + 1);
  }, []);
  useEffect(() => {
    const operation = new AbortController();
    const invalidate = () => {
      operation.abort();
      setState(previous => ({ ...previous, authority: null }));
    };
    if (!path || !authority) {
      setState(previous => ({ ...previous, authority: null, loading: false, error: "" }));
      return invalidate;
    }
    const epoch = sessionWorkEpoch();
    setState(previous => ({ path, authority: null, data: previous.path === path ? previous.data : null, loading: true, error: "" }));
    api<T>(path, { signal: operation.signal }).then(data => {
      if (!operation.signal.aborted && epoch === sessionWorkEpoch()) setState({ path, authority, data, loading: false, error: "" });
    }).catch(error => {
      if (!operation.signal.aborted && epoch === sessionWorkEpoch()) setState(previous => ({ path, authority: null, data: previous.path === path ? previous.data : null, loading: false, error: errorText(error) }));
    });
    return invalidate;
  }, [path, authority, revision]);
  const samePath = path === state.path;
  return {
    data: samePath ? state.data : null,
    ready: Boolean(authority && samePath && authority === state.authority && !state.loading && !state.error),
    loading: Boolean(path && (!samePath || state.loading || (!state.error && authority !== state.authority))),
    error: samePath ? state.error : "", reload,
  };
}

function useReviewAction(ready: boolean, recheck: () => void) {
  const { session, status } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const epoch = sessionWorkEpoch();
  const key = ready ? reviewAuthorityKey(session, status, epoch) : null;
  const current = useRef({ key, epoch, csrfToken: session?.csrfToken ?? "", recheck });
  current.current = { key, epoch, csrfToken: session?.csrfToken ?? "", recheck };
  const controller = useRef<ReturnType<typeof createReviewActionController> | null>(null);
  if (!controller.current) controller.current = createReviewActionController({
    authority: () => current.current.key && current.current.epoch === sessionWorkEpoch() ? { key: current.current.key, csrfToken: current.current.csrfToken } : null,
    busy: setBusy, error: error => setIssue(errorText(error)), recheck: () => current.current.recheck(),
  });
  useEffect(() => () => controller.current?.cancel(), []);
  return { busy, issue, clearIssue: () => setIssue(""), run: controller.current.run };
}

function ReviewContent() {
  const { session } = useSession();
  const enabled = session!.capabilities.editorialReview === true;
  const selected = useSearchParams().get("post");
  const queue = useReviewResource<ReviewQueueData>("/api/admin/review");
  const detail = useReviewResource<{ post: ReviewPost }>(selected ? "/api/admin/posts/" + encodeURIComponent(selected) : null);
  const [receipt, setReceipt] = useState("");
  const receiptLine = useRef<HTMLParagraphElement>(null);
  const reloadQueue = queue.reload;
  // A decided item leaves the list, taking focus with it: say what happened and move focus to that line (M-084).
  const decided = useCallback((message: string) => {
    setReceipt(message);
    reloadQueue();
    requestAnimationFrame(() => receiptLine.current?.focus());
  }, [reloadQueue]);
  if (!enabled) return <div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div>;
  return <div className="ct-page ct-review-page"><header className="ct-heading"><div><span className="ct-eyebrow">Editorial review</span><h1>Human review and publication.</h1><p>Check the recording, permissions and supporting context before making a post public.</p></div><button type="button" className="ct-button ct-button-soft" onClick={queue.reload} disabled={queue.loading}>Refresh queue</button></header>
    {receipt && <p className="ct-success-text" role="status" ref={receiptLine} tabIndex={-1}>{receipt}</p>}
    {queue.error && <Problem message={queue.error} retry={queue.reload} />}
    <p className="ct-field-note">Unsent review text stays in this tab during sign-in recovery. Reloading, closing this tab or choosing another post discards unsent changes.</p>
    <div className="ct-review-layout"><section className="ct-review-list"><h2>Posts to review</h2>{queue.loading && <Loading text="Checking the current review queue…" />}<Activity mode={queue.ready ? "visible" : "hidden"}>{!queue.data?.posts.length ? <p className="ct-muted">No posts are waiting in this queue.</p> : queue.data.posts.map(post => <Link key={post.id} href={"/review-queue/?post=" + encodeURIComponent(post.id)} className={"ct-thread-row" + (selected === post.id ? " selected" : "")}><strong>{post.author.displayName}</strong><span>{post.caption || "Post awaiting review"}</span><small>{post.place?.name} · {post.status.replaceAll("_", " ")}</small></Link>)}</Activity></section>
      <section className="ct-review-detail">{!selected && <Empty title="Make the details count."><p>Choose a post to review its source recording and prepare the article.</p></Empty>}{detail.loading && <Loading text="Checking current private review material…" />}{detail.error && <Problem message={detail.error} retry={detail.reload} />}<Activity mode={detail.ready ? "visible" : "hidden"}>{detail.data && <ReviewEditor key={detail.data.post.id} post={detail.data.post} ready={detail.ready} recheck={() => { queue.reload(); detail.reload(); }} onChanged={message => { setReceipt(message); queue.reload(); detail.reload(); }} />}</Activity></section>
    </div>
    <Activity mode={queue.ready ? "visible" : "hidden"}>{Boolean(queue.data?.reports.length) && <section className="ct-form-section"><h2>Reports awaiting attention</h2>{queue.data!.reports.map(report => <ReportDecision key={report.id} report={report} ready={queue.ready} recheck={queue.reload} onChanged={() => decided("The report is closed and your note is recorded.")} />)}</section>}
    {Boolean(queue.data?.articlesNeeded?.length) && <section className="ct-form-section"><h2>Live posts that need an article</h2><p className="ct-field-note">The AI writer could not ground these articles. Open each post and write it in the staff article panel.</p><ul>{queue.data!.articlesNeeded!.map(item => <li key={item.id}><Link className="ct-text-link" href={postPath(item.id)}>{item.title}</Link> <span className="ct-field-note">by {item.owner}</span></li>)}</ul></section>}
    {Boolean(queue.data?.serviceAttachments?.length) && <section className="ct-form-section"><h2>Services added to other people’s posts</h2><p className="ct-field-note">Requests from before services went live without approval. Approve only when the service and its examples really relate to the post.</p>{queue.data!.serviceAttachments!.map(item => <ServiceDecision key={item.id} item={item} ready={queue.ready} recheck={queue.reload} onChanged={() => decided("Your decision on the service is recorded.")} />)}</section>}
    {Boolean(queue.data?.placeRequests.length) && <section className="ct-form-section"><h2>Place requests awaiting attention</h2>{queue.data!.placeRequests.map(place => <PlaceDecision key={place.id} place={place} ready={queue.ready} recheck={queue.reload} onChanged={() => decided("Your decision on the place is recorded.")} />)}</section>}</Activity>
  </div>;
}

function ReviewEditor({ post, ready, recheck, onChanged }: { post: ReviewPost; ready: boolean; recheck(): void; onChanged(message: string): void }) {
  const [draft, setDraft] = useState(() => createReviewDraft(post));
  const { transcript, article, facts, rights, accuracy, removalReason } = draft;
  const sameVersion = reviewVersionMatches(draft, post);
  const { busy, issue, clearIssue, run } = useReviewAction(ready && sameVersion, recheck);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { const player = audio.current; return () => player?.pause(); }, []);
  const words = [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(article)].filter(segment => segment.isWordLike).length;
  async function remove() {
    if (busy || !sameVersion || !removalReason.trim()) return;
    clearIssue();
    await run((signal, csrfToken) => api<{ post: { id: string; status: string; version: number } }>("/api/admin/posts/" + encodeURIComponent(post.id) + "/remove", { method: "POST", csrfToken, signal, body: { version: draft.version, reason: removalReason.trim() } }), result => {
      if (result.post.id !== post.id || result.post.status !== "removed") throw new ApiError("Removal was not confirmed. Refresh the post to check its status.", 502);
      setDraft(current => ({ ...current, version: result.post.version }));
      onChanged("The post was removed from public view.");
    });
  }
  async function publish(event: FormEvent) {
    event.preventDefault();
    if (busy || !sameVersion || !facts || !rights || !accuracy || !transcript.trim() || words < 300) return;
    clearIssue();
    await run((signal, csrfToken) => api<{ post: { id: string; status: string; version: number }; notificationId: string }>("/api/admin/posts/" + encodeURIComponent(post.id) + "/review", { method: "POST", csrfToken, signal, body: { version: draft.version, transcript: transcript.trim(), article: article.trim(), factsChecked: facts, rightsReviewed: rights, transcriptChecked: accuracy } }), result => {
      if (result.post.id !== post.id || result.post.status !== "published") throw new ApiError("Publication was not confirmed. Refresh the post to check its status.", 502);
      setDraft(current => ({ ...current, version: result.post.version }));
      onChanged("Post published. A publication update is available in the account’s Activity.");
    });
  }
  return <div><header className="ct-review-post-heading"><h2>{post.author.displayName}</h2><p>{post.caption}</p><span className="ct-status">{post.status.replaceAll("_", " ")}</span>{post.status === "published" && <Link className="ct-text-link" href={postPath(post.id)}>Open published post ↗</Link>}</header>
    <div className="ct-review-media">{post.media.map(item => <MediaTile key={item.id} item={item} />)}</div>
    {safeMediaUrl(post.narration?.url) && <section className="ct-narration"><h2>Source recording</h2><p className="ct-field-note">{post.narrationVisibility === "private" ? "Private recording. Review access does not make playback public." : "Public playback will include its equivalent transcript."}</p><audio ref={audio} src={safeMediaUrl(post.narration?.url)} controls preload="none" {...narrationPlaybackProps} /></section>}
    {post.privateContext && <details className="ct-context" open><summary>Private supporting context</summary><RichView value={post.privateContext} /></details>}
    {!sameVersion && <div className="ct-info" role="status"><p>This post changed while you were reviewing it. Your unsent text is still here. Check the latest source before continuing.</p><button type="button" className="ct-button ct-button-soft" disabled={!ready || busy} onClick={() => { setDraft(current => acceptReviewVersion(current, post)); clearIssue(); }}>Review latest version</button></div>}
    {post.status !== "published" && post.status !== "removed" ? <form onSubmit={event => void publish(event)}><fieldset className="ct-form-fields" disabled={busy || !ready || !sameVersion}><label className="ct-field">Accurate transcript<textarea rows={9} value={transcript} onChange={event => setDraft(current => ({ ...current, transcript: event.target.value }))} maxLength={50000} required /></label><label className="ct-check"><input type="checkbox" checked={accuracy} onChange={event => setDraft(current => ({ ...current, accuracy: event.target.checked }))} required /><span>I checked the transcript against the recording, including names and language.</span></label>
      <RichText label="Reviewed article" value={article} onChange={article => setDraft(current => ({ ...current, article }))} maxLength={50000} /><p className="ct-field-note">{words} words · At least 300 useful, supported words are required. Do not invent details to reach the minimum.</p>
      <label className="ct-check"><input type="checkbox" checked={facts} onChange={event => setDraft(current => ({ ...current, facts: event.target.checked }))} required /><span>I checked the article against the source material and removed unsupported claims.</span></label><label className="ct-check"><input type="checkbox" checked={rights} onChange={event => setDraft(current => ({ ...current, rights: event.target.checked }))} required /><span>I reviewed the media rights and permission information.</span></label><button className="ct-button" type="submit" disabled={busy || !ready || !sameVersion || !facts || !rights || !accuracy || words < 300 || !transcript.trim()}>{busy ? "Publishing reviewed post…" : "Publish reviewed post"}</button><p className="ct-field-note">This records a human-reviewed article. It does not claim automatic transcription or AI generation.</p></fieldset></form> : <>{post.article && <section><h3>Reviewed article</h3><RichView value={post.article} /></section>}{(transcript || article) && <details className="ct-context"><summary>Your retained review text</summary><p>This post is {post.status}. No further review has been submitted from this editor.</p><label className="ct-field">Retained transcript<textarea rows={6} value={transcript} readOnly /></label><label className="ct-field">Retained article<textarea rows={6} value={article} readOnly /></label></details>}</>}
    {post.status !== "removed" && <details className="ct-context"><summary>Remove this post</summary><p>Remove the post from public view and disable its attached offerings. Record the reason for this decision.</p><label className="ct-field">Removal reason<textarea rows={3} maxLength={2000} value={removalReason} onChange={event => setDraft(current => ({ ...current, removalReason: event.target.value }))} disabled={busy || !ready || !sameVersion} /></label><button type="button" className="ct-button ct-button-soft" disabled={busy || !ready || !sameVersion || !removalReason.trim()} onClick={() => void remove()}>Remove post</button></details>}
    {issue && <Problem message={issue} />}
  </div>;
}

function ReportDecision({ report, ready, recheck, onChanged }: { report: ReviewQueueData["reports"][number]; ready: boolean; recheck(): void; onChanged(): void }) {
  const [note, setNote] = useState("");
  const { busy, issue, clearIssue, run } = useReviewAction(ready, recheck);
  async function resolve(resolution: "resolved" | "dismissed") {
    if (busy || !note.trim()) return;
    clearIssue();
    await run((signal, csrfToken) => api("/api/admin/reports/" + encodeURIComponent(report.id) + "/resolve", { method: "POST", csrfToken, signal, body: { resolution, note: note.trim() } }), onChanged);
  }
  async function removeService() {
    if (busy || !report.attachment || !note.trim()) return;
    clearIssue();
    await run((signal, csrfToken) => api("/api/admin/service-attachments/" + encodeURIComponent(report.attachment!.id) + "/review", { method: "POST", csrfToken, signal, body: { decision: "remove", note: note.trim().slice(0, 500) } }), onChanged);
  }
  const attachment = report.attachment;
  return <article className="ct-review-note"><strong>{report.reason.replaceAll("_", " ")}{attachment ? " · a service on the post" : ""}</strong><p>{report.details}</p>
    {attachment && <div className="ct-info"><p><strong>{attachment.service.name}</strong> by {attachment.provider}{attachment.status !== "active" ? " · already off the post" : ""}</p><p className="ct-field-note">{attachment.service.description}</p>{attachment.relevanceNote && <p><strong>How it relates, in the provider’s words:</strong> {attachment.relevanceNote}</p>}</div>}
    <Link className="ct-text-link" href={"/review-queue/?post=" + encodeURIComponent(report.postId)}>Open reported post{report.postTitle ? ": " + report.postTitle : ""}</Link><label className="ct-field">Review note<textarea rows={3} value={note} onChange={event => setNote(event.target.value)} maxLength={3000} disabled={busy || !ready} /></label><div className="ct-actions">{attachment?.status === "active" && <button className="ct-button ct-button-soft" type="button" disabled={busy || !ready || !note.trim()} onClick={() => void removeService()}>Remove the service from the post</button>}<button className="ct-button ct-button-soft" type="button" disabled={busy || !ready || !note.trim()} onClick={() => void resolve("resolved")}>Mark resolved</button><button className="ct-text-button" type="button" disabled={busy || !ready || !note.trim()} onClick={() => void resolve("dismissed")}>Dismiss report</button></div>{issue && <Problem message={issue} />}</article>;
}

/**
 * A member-added place (M-088). Members may already be posting with it, so staff approve it as it
 * is (posts keep it), say it is the same as a place we have (posts move there) or turn it down.
 */
function PlaceDecision({ place, ready, recheck, onChanged }: { place: ReviewQueueData["placeRequests"][number]; ready: boolean; recheck(): void; onChanged(): void }) {
  const [kind, setKind] = useState("locality");
  const [evidence, setEvidence] = useState("");
  const [source, setSource] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [sameQuery, setSameQuery] = useState("");
  const [same, setSame] = useState<Place[]>([]);
  const [note, setNote] = useState("");
  const { busy, issue, clearIssue, run } = useReviewAction(ready, recheck);
  const evidenceBody = () => ({ confirmedFine: true, kind, evidence: evidence.trim(), ...(source.trim() ? { sourceUrl: source.trim() } : {}) });
  async function approve(event: FormEvent) {
    event.preventDefault();
    if (busy || !confirmed || evidence.trim().length < 20) return;
    clearIssue();
    await run((signal, csrfToken) => api("/api/admin/place-requests/" + encodeURIComponent(place.id) + "/approve", { method: "POST", csrfToken, signal, body: evidenceBody() }), onChanged);
  }
  async function findSame() {
    if (sameQuery.trim().length < 2) return;
    try { setSame((await api<PlaceSearch>("/api/places?q=" + encodeURIComponent(sameQuery.trim()) + "&countryCode=" + encodeURIComponent(place.countryCode))).items); } catch { setSame([]); }
  }
  async function merge(target: Place) {
    if (busy) return;
    clearIssue();
    await run((signal, csrfToken) => api("/api/admin/place-requests/" + encodeURIComponent(place.id) + "/approve", { method: "POST", csrfToken, signal, body: { ...evidenceBody(), confirmedFine: true, evidence: evidence.trim().length >= 20 ? evidence.trim() : `Same place as ${target.name}, ${target.parentName ?? target.countryCode}.`, existingPlaceId: target.id } }), onChanged);
  }
  async function reject() {
    if (busy || note.trim().length < 5) return;
    clearIssue();
    await run((signal, csrfToken) => api("/api/admin/place-requests/" + encodeURIComponent(place.id) + "/reject", { method: "POST", csrfToken, signal, body: { note: note.trim() } }), onChanged);
  }
  const used = place.posts ?? 0;
  return <details className="ct-context"><summary>{place.name} · {place.parentName} · {place.countryCode}{used ? ` · on ${used} post${used === 1 ? "" : "s"}` : ""}</summary>
    {place.pin && <p className="ct-field-note">The member marked it on a map: <a href={`https://www.openstreetmap.org/?mlat=${place.pin.latitude}&mlon=${place.pin.longitude}#map=16/${place.pin.latitude}/${place.pin.longitude}`} target="_blank" rel="noreferrer">open the pin on OpenStreetMap</a> (about 100 m accurate).</p>}
    <form onSubmit={event => void approve(event)}><fieldset className="ct-form-fields" disabled={busy || !ready}>
      <h3 className="ct-small-heading">Add it as a new place</h3>
      <label className="ct-field">Locality type<select value={kind} onChange={event => setKind(event.target.value)}>{["town", "village", "hamlet", "suburb", "neighbourhood", "locality"].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label className="ct-field">Evidence used to verify this place<textarea value={evidence} onChange={event => setEvidence(event.target.value)} rows={4} minLength={20} maxLength={3000} required /></label>
      <label className="ct-field">Source URL <span className="ct-optional">Optional · HTTPS</span><input type="url" pattern="https://.*" value={source} onChange={event => setSource(event.target.value)} /></label>
      <label className="ct-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required /><span>I verified this is a genuine fine locality, not a country, region or broad city.</span></label>
      <button className="ct-button ct-button-soft" type="submit" disabled={busy || !ready || !confirmed || evidence.trim().length < 20}>{busy ? "Saving…" : "Approve place"}</button>
    </fieldset></form>
    <fieldset className="ct-form-fields" disabled={busy || !ready}>
      <h3 className="ct-small-heading">Same as a place we have</h3>
      <div className="ct-actions"><label className="ct-field">Find the place<input type="search" value={sameQuery} onChange={event => setSameQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void findSame(); } }} /></label><button type="button" className="ct-button ct-button-soft" onClick={() => void findSame()}>Find</button></div>
      {same.length > 0 && <ul className="ct-place-results" aria-label="Places to merge into">{same.slice(0, 8).map(target => <li key={target.id}><button type="button" onClick={() => void merge(target)}><strong>Use {target.name}</strong><span>{[target.parentName, target.regionName].filter(Boolean).join(" · ")}{used ? ` · moves ${used} post${used === 1 ? "" : "s"}` : ""}</span></button></li>)}</ul>}
    </fieldset>
    <fieldset className="ct-form-fields" disabled={busy || !ready}>
      <h3 className="ct-small-heading">Turn it down</h3>
      <label className="ct-field">Reason<input value={note} maxLength={500} onChange={event => setNote(event.target.value)} placeholder="For example: this is a whole city" /></label>
      <button type="button" className="ct-button ct-button-soft" disabled={note.trim().length < 5} onClick={() => void reject()}>Turn down</button>
      <p className="ct-field-note">Nobody can choose it again. Posts already using it keep the name.</p>
    </fieldset>
    {issue && <Problem message={issue} />}
  </details>;
}

function ServiceDecision({ item, ready, recheck, onChanged }: { item: NonNullable<ReviewQueueData["serviceAttachments"]>[number]; ready: boolean; recheck(): void; onChanged(): void }) {
  const [note, setNote] = useState("");
  const { busy, issue, clearIssue, run } = useReviewAction(ready, recheck);
  async function decide(decision: "approve" | "decline") {
    if (busy) return;
    clearIssue();
    await run((signal, csrfToken) => api("/api/admin/service-attachments/" + encodeURIComponent(item.id) + "/review", { method: "POST", csrfToken, signal, body: { decision, ...(note.trim() ? { note: note.trim() } : {}) } }), onChanged);
  }
  return <details className="ct-context"><summary>{item.service.name} by {item.provider} · on {item.creator}’s post</summary>
    <p><Link className="ct-text-link" href={postPath(item.postId)}>{item.postTitle}</Link></p>
    <p className="ct-field-note">{item.service.description}</p>
    <p><strong>How it relates, in the provider’s words:</strong> {item.relevanceNote}</p>
    <fieldset className="ct-form-fields" disabled={busy || !ready}>
      <label className="ct-field">Note to the provider <span className="ct-optional">Optional · sent if you decline</span><textarea value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={500} /></label>
      <div className="ct-actions"><button className="ct-button ct-button-soft" type="button" onClick={() => void decide("approve")}>{busy ? "Saving…" : "Approve"}</button><button className="ct-button ct-button-soft" type="button" onClick={() => void decide("decline")}>Decline</button></div>
      {issue && <Problem message={issue} />}
    </fieldset></details>;
}
