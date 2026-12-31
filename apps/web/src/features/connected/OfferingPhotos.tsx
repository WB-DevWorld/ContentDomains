"use client";
import Link from "next/link";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import type { MediaItem } from "./contracts";
import { useDataSaver } from "./data-saver";
import { hiddenFromVisitors, listed, MAX_OFFERING_PHOTOS, photoAddress, photoLine, photosToShow, photoWait } from "./offering-photos";
import { shrinkPhoto } from "./photo-shrink";
import { PlanHint } from "./plan-hint";
import type { usePages } from "./post-pages";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { addToPost, pickForPost } from "./studio-start";
import { fileKind, uploadFile, type UploadReservation } from "./upload";
import "./v10-studio.css";
import "./studio-polish.css";

type Sending = { key: string; file: File; preview: string; state: "waiting" | "sending" | "stopped"; percent: number; note: string };
/** More photos than this open with a press, so the rest of the form stays near. */
const STEP = 24;

/** Choose or upload the photos of a product or service, without leaving its form. */
export function OfferingPhotos({ library, value, saved, noun, onChange, onWait }: { library: ReturnType<typeof usePages<MediaItem>>; value: string[]; /** Photos the offering already shows. */ saved: MediaItem[]; noun: "product" | "service"; onChange(change: (ids: string[]) => string[]): void; /** Why the form cannot go yet, or "". */ onWait(reason: string): void }) {
  const { session, status } = useSession();
  const enabled = status === "authenticated" && Boolean(session?.capabilities.media);
  const dataSaver = useDataSaver();
  const formId = useId();
  const [sending, setSending] = useState<Sending[]>([]);
  const [sent, setSent] = useState<MediaItem[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [madePublic, setMadePublic] = useState<string[]>([]);
  const [refused, setRefused] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [shown, setShown] = useState(STEP);
  const input = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const running = useRef<{ key: string; attempt: AbortController } | null>(null);
  const tickets = useRef(new Map<string, { current: UploadReservation | null }>());
  const removed = useRef(new Set<string>());
  const previewUrls = useRef<string[]>([]);
  const moreButton = useRef<HTMLButtonElement>(null);
  const current = useRef(value);
  current.current = value;
  useEffect(() => {
    // Back after signing in again: the form was only put aside, and its preview addresses had been given up.
    if (previewUrls.current.length) {
      previewUrls.current = [];
      setPreviews({});
      setSending(items => items.map(item => { const preview = URL.createObjectURL(item.file); previewUrls.current.push(preview); return { ...item, preview }; }));
    }
    return () => { running.current?.attempt.abort(); for (const url of previewUrls.current) URL.revokeObjectURL(url); };
  }, []);

  // The library names a file as soon as its upload is reserved. Until it has arrived, its own tile speaks for it.
  const onTheWay = new Set([...tickets.current.values()].map(ticket => ticket.current?.id));
  const photos = photosToShow(library.items, sent, saved, item => onTheWay.has(item.id) || (item.status === "pending" && removed.current.has(item.id)))
    .map(item => madePublic.includes(item.id) ? { ...item, privacy: { visibility: "public" as const } } : item);
  const inputId = (id: string) => formId + id;
  const full = value.length >= MAX_OFFERING_PHOTOS;

  function patch(key: string, change: Partial<Sending>) { setSending(items => items.map(item => item.key === key ? { ...item, ...change } : item)); }
  /** Several at once: they go one after another, and one that fails does not hold up the others. */
  function pick(files: File[]) {
    const images = files.filter(file => fileKind(file) === "image" && file.size);
    const waiting = sending.filter(item => item.state !== "stopped").length;
    const chosen = pickForPost(images, Math.max(MAX_OFFERING_PHOTOS - value.length - waiting, 1), () => "image");
    setNote([
      images.length < files.length ? "Choose JPEG, PNG or WebP photos." : "",
      chosen.length < images.length ? `A ${noun} shows up to ${MAX_OFFERING_PHOTOS} photos, so only the first ${chosen.length === 1 ? "one was" : chosen.length + " were"} taken.` : "",
    ].filter(Boolean).join(" "));
    setSending(items => [...items, ...chosen.map(file => {
      const preview = URL.createObjectURL(file);
      previewUrls.current.push(preview);
      return { key: crypto.randomUUID(), file, preview, state: "waiting" as const, percent: 0, note: "" };
    })]);
  }
  async function send(entry: Sending) {
    if (!session) return;
    const attempt = new AbortController();
    running.current = { key: entry.key, attempt };
    const ticket = tickets.current.get(entry.key) ?? { current: null };
    tickets.current.set(entry.key, ticket);
    patch(entry.key, { state: "sending", percent: 0, note: "" });
    try {
      // Reduce only a fresh upload, then keep the reduced copy so a retry sends the same bytes.
      let file = entry.file;
      if (!ticket.current && dataSaver) { file = await shrinkPhoto(file, true); patch(entry.key, { file }); }
      const item = await uploadFile(file, session.csrfToken, percent => patch(entry.key, { percent }), attempt.signal, ticket, { accountId: session.account.id, userId: session.user.id });
      const hadFocus = document.activeElement?.id === inputId(entry.key);
      tickets.current.delete(entry.key);
      setSent(items => [item, ...items]);
      setPreviews(current => ({ ...current, [item.id]: entry.preview }));
      setSending(items => items.filter(other => other.key !== entry.key));
      onChange(ids => addToPost(ids, [item.id], MAX_OFFERING_PHOTOS));
      if (current.current.length >= MAX_OFFERING_PHOTOS) setNote(`You already have ${MAX_OFFERING_PHOTOS} photos, so the new one is only in your library.`);
      library.reload();
      if (hadFocus) uploadButton.current?.focus();
    } catch (error) {
      patch(entry.key, { state: "stopped", note: attempt.signal.aborted ? "Upload stopped." : errorText(error) });
    } finally { if (running.current?.attempt === attempt) running.current = null; }
  }
  useEffect(() => {
    const next = sending.find(item => item.state === "waiting");
    if (next && enabled && !running.current) void send(next);
  }, [sending, enabled]);
  function stop(entry: Sending) {
    if (running.current?.key === entry.key) running.current.attempt.abort();
    else patch(entry.key, { state: "stopped", note: "Upload stopped." });
  }
  function remove(entry: Sending) {
    const id = tickets.current.get(entry.key)?.current?.id;
    if (id) removed.current.add(id);
    tickets.current.delete(entry.key);
    setSending(items => items.filter(item => item.key !== entry.key));
    uploadButton.current?.focus();
  }

  // A chosen photo that turns out to be unusable leaves the choice, and the seller is told which one.
  const failed = photos.filter(item => item.status === "failed" && value.includes(item.id));
  useEffect(() => {
    if (!failed.length) return;
    onChange(ids => ids.filter(id => !failed.some(item => item.id === id)));
    setRefused(names => [...names, ...failed.map(item => item.fileName || "A photo")]);
  }, [failed.map(item => item.id).join()]);

  const chosen = photos.filter(item => value.includes(item.id));
  const wait = photoWait({
    sending: sending.filter(item => item.state !== "stopped").length,
    // One that is on the offering already does not hold up a change of its price.
    asking: chosen.filter(item => hiddenFromVisitors(item) && !saved.some(other => other.id === item.id)).length,
    preparing: chosen.filter(item => item.status === "uploaded" || item.status === "processing").length,
  });
  useEffect(() => { onWait(wait); }, [wait]);
  // While a photo of this form is being checked, ask again so that it shows as ready by itself.
  const checking = photos.some(item => (item.status === "uploaded" || item.status === "processing") && (value.includes(item.id) || sent.some(other => other.id === item.id)));
  useEffect(() => {
    if (!checking || status !== "authenticated") return;
    const timer = setInterval(() => { if (!document.hidden) library.reload(); }, 5000);
    return () => clearInterval(timer);
  }, [checking, status, library.reload]);

  const visible = photos.filter((item, index) => index < shown || value.includes(item.id));
  const more = photos.length > shown || Boolean(library.nextCursor);
  async function showMore() {
    const next = photos[shown]?.id;
    setShown(count => count + STEP);
    if (photos.length <= shown + STEP) await library.more();
    // The button goes once everything is there: keep the person's place.
    setTimeout(() => { if (!moreButton.current && document.activeElement === document.body) ((next && document.getElementById(inputId(next))) || heading.current)?.focus({ preventScroll: true }); });
  }
  function choose(id: string, on: boolean) {
    setNote("");
    onChange(ids => on ? addToPost(ids, [id], MAX_OFFERING_PHOTOS) : ids.filter(other => other !== id));
  }
  const unusable = visible.some(item => item.status === "failed" || item.status === "pending");

  return <>
    <div className="op-head">
      <button ref={uploadButton} className="ct-button ct-button-soft" type="button" disabled={!enabled} onClick={() => input.current?.click()}><Icon name="plus" size={18} /> Upload photos</button>
      <input ref={input} className="ct-sr" type="file" multiple accept="image/jpeg,image/png,image/webp" tabIndex={-1} aria-hidden="true" aria-label="Upload photos" onChange={event => { pick(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      <p ref={heading} tabIndex={-1} className="ct-field-note" role="status">{value.length} of {MAX_OFFERING_PHOTOS} chosen.{full ? " Untick one to choose another." : ""}</p>
    </div>
    {!enabled && <p className="ct-field-note">{status === "authenticated" ? "Uploads are not available right now. You can still choose from your library." : "Sign in to upload photos."}</p>}
    {note && <p className="ct-field-note" role="status">{note}</p>}
    {refused.length > 0 && <p className="ct-error-text" role="alert">{listed(refused)} couldn’t be used. Choose or upload another photo.</p>}
    {library.error && <Problem message={library.error} retry={library.reload} />}
    {library.loading && !library.data && <Loading text="Opening your photos…" />}
    {library.data && !visible.length && !sending.length && <p className="ct-muted">No photos yet. Upload the first one here.</p>}
    {(visible.length > 0 || sending.length > 0) && <div className="ct-asset-choices st-tiles op-grid" role="group" aria-label="Your photos">
      {sending.map(entry => <div className="op-photo" key={entry.key} role="group" aria-label={entry.file.name || "Photo"}>
        <div className="ct-asset-choice st-tile"><img src={entry.preview} alt="" /></div>
        <span className="op-name">{entry.file.name || "Photo"}</span>
        {entry.state === "stopped" ? <p className="ct-error-text" role="alert">{entry.note}<PlanHint message={entry.note} /></p>
          : <><progress className="op-progress" max={100} value={entry.percent} aria-label={"Upload of " + (entry.file.name || "your photo")} /><span className="op-line">{entry.state === "waiting" ? "Waiting its turn" : entry.percent === 100 ? "Almost there…" : `Uploading ${entry.percent}%`}</span></>}
        <button id={inputId(entry.key)} className="ct-text-button" type="button" onClick={() => entry.state === "stopped" ? patch(entry.key, { state: "waiting", note: "" }) : stop(entry)}>{entry.state === "stopped" ? "Try again" : "Stop"}<span className="ct-sr"> {entry.file.name}</span></button>
        {entry.state === "stopped" && <button className="ct-text-button" type="button" onClick={() => remove(entry)}>Remove<span className="ct-sr"> {entry.file.name}</span></button>}
      </div>)}
      {visible.map(item => {
        const order = value.indexOf(item.id), on = order >= 0, line = photoLine(item, order);
        const picture = photoAddress(item) ?? previews[item.id];
        return <Fragment key={item.id}>
          <div className="op-photo">
            <label className={"ct-asset-choice st-tile" + (on ? " selected" : "")}>
              <input id={inputId(item.id)} type="checkbox" checked={on} disabled={!on && (full || item.status === "failed" || item.status === "pending")} aria-describedby={line ? inputId(item.id) + "-line" : undefined} onChange={event => choose(item.id, event.target.checked)} />
              {picture ? <img src={picture} alt="" loading="lazy" /> : <span className="ct-asset-kind" aria-hidden="true">No picture</span>}
              <span className="st-tile-mark" aria-hidden="true">{on && <Icon name="check" size={16} />}</span>
            </label>
            <label className="op-name" htmlFor={inputId(item.id)}>{item.fileName || "Photo"}</label>
            {line && <span className="op-line" id={inputId(item.id) + "-line"}>{line}</span>}
          </div>
          {on && hiddenFromVisitors(item) && <MakePublic item={item} noun={noun} onPublic={() => { setMadePublic(ids => [...ids, item.id]); library.reload(); document.getElementById(inputId(item.id))?.focus(); }} onLeave={() => { choose(item.id, false); document.getElementById(inputId(item.id))?.focus(); }} />}
        </Fragment>;
      })}
    </div>}
    {unusable && <p className="ct-field-note">You can finish or delete a photo that didn’t work in <Link className="ct-text-link" href="/library/">your library</Link>.</p>}
    {library.moreError && <p className="ct-error-text" role="alert">{library.moreError}</p>}
    {more && <button ref={moreButton} className="ct-text-button" type="button" aria-disabled={library.moreBusy} onClick={() => { if (!library.moreBusy) void showMore(); }}>{library.moreBusy ? "Opening more photos…" : "Show more photos"}</button>}
  </>;
}

/** The photo's own setting wins over the offering, so visitors would see no picture. Only the seller can change that. */
function MakePublic({ item, noun, onPublic, onLeave }: { item: MediaItem; noun: string; onPublic(): void; onLeave(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function makePublic() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      await api("/api/media/" + encodeURIComponent(item.id) + "/visibility", { method: "PATCH", csrfToken: session.csrfToken, body: { visibility: "public" } });
      onPublic();
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="mr-question" role="group" aria-label={"Who can see " + (item.fileName || "this photo")}>
    <p role="status">This photo {item.privacy?.visibility === "private" ? "is private" : "isn’t public"}. People will see it with your {noun}. Make it public?{item.usedOnPost && " It is also in a post, and can be seen there too."}</p>
    <div className="ct-actions">
      <button className="ct-button" type="button" aria-disabled={busy} onClick={() => void makePublic()}>{busy ? "Making it public…" : "Make it public"}</button>
      <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onLeave}>Leave it out</button>
    </div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}
