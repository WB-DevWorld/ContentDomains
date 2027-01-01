"use client";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { narrationPlaybackProps } from "./audio-guard";
import type { MediaItem } from "./contracts";
import { safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { canStartAgain, TRANSCRIPT_LIMIT, wordsToFill, type Heard } from "./transcript-state";
import "./transcript.css";

const ASK_AGAIN_MS = 4000;
/** About two minutes. Nobody is kept from posting by a slow answer. */
const MAXIMUM_ASKS = 30;

/**
 * Studio, before posting (M-233): the creator can have the AI write down what they said, correct it, and
 * post with their own words. Only when they ask, because it sends the recording to the AI before the post exists.
 * Give it `key={recording.id}`, so that one recording's words are never shown with another.
 */
export function TranscriptCheck({ recording, isPrivate, spent, value, onChange }: { recording: MediaItem; isPrivate: boolean; /** The month's AI articles are used. */ spent: boolean; value: string; onChange: (text: string) => void }) {
  const { session } = useSession();
  const ready = recording.status === "ready";
  const path = "/api/media/" + encodeURIComponent(recording.id) + "/transcript";
  const heard = useResource<Heard>(ready ? path : null, session?.account.id);
  const [asked, setAsked] = useState(false);
  const [sending, setSending] = useState(false);
  const [issue, setIssue] = useState("");
  const [late, setLate] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const state = heard.data?.state;
  const original = state === "ready" ? heard.data?.transcript : undefined;
  const working = state === "working" && !late;
  useEffect(() => {
    if (!working) return;
    let asks = 0;
    const timer = setInterval(() => { if (document.hidden) return; if (++asks > MAXIMUM_ASKS) setLate(true); else heard.reload(); }, ASK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [working, heard.reload]);
  const fill = wordsToFill(value, heard.data, asked);
  useEffect(() => {
    if (fill === null) return;
    setAsked(false);
    onChange(fill);
  }, [fill]); // eslint-disable-line react-hooks/exhaustive-deps
  async function ask() {
    if (!session || sending) return;
    setAsked(true); setIssue(""); setLate(false);
    if (original) return;
    setSending(true);
    try { await api<Heard>(path, { method: "POST", csrfToken: session.csrfToken }); heard.reload(); }
    catch (error) { setAsked(false); setIssue(errorText(error)); }
    finally { setSending(false); }
  }
  const audio = safeMediaUrl(recording.url);
  const busy = sending || working;
  return <section className="tr-check" aria-labelledby="st-words-title">
    <h3 id="st-words-title">Your words in writing <span>Optional</span></h3>
    <p className="ct-field-note">{spent ? "You can type what you say in the recording." : "We write your words down after you post. AI can mishear names and places, so you can also check them now."}{" "}{isPrivate ? "Only you will see them." : "They appear under your recording, and you can correct them at any time."}</p>
    {!spent && !original && state !== "no_speech" && <button type="button" className="ct-button ct-button-soft" disabled={!ready || busy || heard.loading && !heard.data} onClick={() => void ask()}>{busy ? "Writing your words down…" : "Write my words down now"}</button>}
    <div role="status">
      {!ready && !spent && <p className="ct-field-note">You can do this as soon as your recording has been checked.</p>}
      {working && <p className="ct-field-note">This usually takes less than a minute. You can carry on with your post.</p>}
      {late && <p className="ct-field-note">This is taking longer than usual. You can post now and correct the words afterwards.</p>}
      {state === "no_speech" && <p className="ct-field-note">We could not hear anyone speaking in this recording. Listen to it again, or type the words yourself.</p>}
      {state === "unavailable" && !busy && <p className="ct-field-note">We could not write your words down. Try again, type them yourself, or post and correct them afterwards.</p>}
    </div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {audio && <audio className="tr-audio" aria-label="Your recording" src={audio} controls preload="none" {...narrationPlaybackProps} />}
    <label className="ct-field">What you say in the recording<textarea ref={field} rows={6} maxLength={TRANSCRIPT_LIMIT} value={value} onChange={event => { setAsked(false); onChange(event.target.value); }} /></label>
    {canStartAgain(value, original) && <button type="button" className="ct-text-button" onClick={() => { onChange(original!); field.current?.focus(); }}>{value.trim() ? "Go back to the AI’s words" : "Use the AI’s words"}</button>}
  </section>;
}
