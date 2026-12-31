"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { timeLabel } from "../studio/narration";
import { narrationPlaybackProps } from "./audio-guard";
import type { Post } from "./contracts";
import { safeMediaUrl } from "./mode";
import "./post-voice.css";

export type SpokenClip = {
  audio: string;
  seconds: number;
  transcript?: string;
  waveform?: number[];
};

export type VoiceOptions = {
  includeTranscript?: boolean;
};

export function NarrationPlayer({
  audio,
  seconds,
  transcript,
  subject,
  waveform,
  includeTranscript = false,
  sample = false,
}: SpokenClip & VoiceOptions & { subject: string; sample?: boolean }) {
  const player = useRef<HTMLAudioElement>(null);
  const seekBeforeLoad = useRef<number | null>(null);
  const transcriptId = useId();
  const [reading, setReading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(seconds);
  const [error, setError] = useState(false);
  const progress = duration > 0 ? Math.min(1, elapsed / duration) : 0;

  useEffect(() => {
    const active = player.current;
    return () => active?.pause();
  }, []);

  useEffect(() => {
    player.current?.pause();
    seekBeforeLoad.current = null;
    setPlaying(false);
    setElapsed(0);
    setError(false);
    setReading(false);
    setDuration(seconds);
  }, [audio, seconds]);

  async function toggle() {
    const current = player.current;
    if (!current) return;
    if (!current.paused) {
      current.pause();
      return;
    }
    setError(false);
    if (current.error) current.load();
    try {
      await current.play();
    } catch (reason) {
      if (reason instanceof Error && reason.name === "AbortError") return;
      setPlaying(false);
      setError(true);
    }
  }

  function onPlay(current: HTMLAudioElement) {
    if (current.paused) return;
    for (const other of document.querySelectorAll<HTMLAudioElement>(
      "audio[data-narration]",
    )) {
      if (other !== current && !other.paused) other.pause();
    }
    setPlaying(true);
  }

  function seek(value: number) {
    const current = player.current;
    if (!current) return;
    // Seeking before the first play must not trigger an audio download.
    if (current.readyState === 0) seekBeforeLoad.current = value;
    else current.currentTime = value;
    setElapsed(value);
  }

  const message =
    sample && (includeTranscript || reading || error)
      ? "Editorial example · AI-generated imagery and synthetic narration."
      : "";

  return (
    <div className="mv-inline">
      <div
        className="mv-player"
        role="group"
        aria-label={"Spoken explanation of " + subject}
      >
        <audio
          ref={player}
          hidden
          data-narration
          {...narrationPlaybackProps}
          src={audio}
          preload="none"
          onPlay={(event) => onPlay(event.currentTarget)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setElapsed(0);
          }}
          onError={() => {
            setPlaying(false);
            setError(true);
          }}
          onLoadedMetadata={(event) => {
            const current = event.currentTarget;
            if (Number.isFinite(current.duration) && current.duration > 0)
              setDuration(current.duration);
            if (seekBeforeLoad.current !== null) {
              current.currentTime = Math.min(
                seekBeforeLoad.current,
                current.duration || seconds,
              );
              seekBeforeLoad.current = null;
            }
          }}
          onTimeUpdate={(event) => {
            if (seekBeforeLoad.current === null && !event.currentTarget.ended)
              setElapsed(event.currentTarget.currentTime);
          }}
        />
        <button
          type="button"
          className="mv-play"
          aria-label={
            (playing ? "Pause" : "Play") + " narration for " + subject
          }
          title={playing ? "Pause narration" : "Play narration"}
          onClick={toggle}
        >
          <svg
            viewBox="0 0 24 24"
            width="21"
            height="21"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              d={
                playing
                  ? "M6 5h4v14H6zm8 0h4v14h-4z"
                  : "M7 5.65c0-1.04 1.1-1.65 2-1.12l10.2 6.35c.84.53.84 1.71 0 2.24L9 19.47c-.9.53-2-.08-2-1.12z"
              }
            />
          </svg>
        </button>
        <div className="mv-timeline">
          <div className="mv-caption">
            <span>{sample ? "AI voice note" : "Voice note"}</span>
            <span className="mv-time" aria-hidden="true">
              {playing || elapsed > 0 ? (
                <>
                  {timeLabel(elapsed)}
                  <span className="mv-total"> / {timeLabel(duration)}</span>
                </>
              ) : (
                timeLabel(duration)
              )}
            </span>
          </div>
          <div
            className="mv-scrub"
            data-active={playing || elapsed > 0}
            style={{ "--mv-progress": progress * 100 + "%" } as CSSProperties}
          >
            {waveform ? (
              <div className="mv-wave" aria-hidden="true">
                {waveform.map((height, i) => (
                  <i
                    key={i}
                    style={{ height: waveformBarPx(height) }}
                    className={
                      i < progress * waveform.length ? "mv-passed" : ""
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="mv-track" aria-hidden="true" />
            )}
            <input
              aria-label={"Seek narration for " + subject}
              aria-valuetext={timeLabel(elapsed) + " of " + timeLabel(duration)}
              type="range"
              min="0"
              max={duration}
              step="1"
              value={Math.floor(elapsed)}
              onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            />
          </div>
        </div>
        {transcript && (
          <button
            type="button"
            className="mv-read"
            aria-controls={transcriptId}
            aria-expanded={reading}
            aria-label={
              (reading ? "Hide" : "Read") + " transcript for " + subject
            }
            title={reading ? "Hide transcript" : "Read transcript"}
            onClick={() => setReading(!reading)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <rect x="4" y="2.5" width="16" height="19" rx="3" />
              <path d="M8 8h8M8 12h8M8 16h5" />
            </svg>
            <span>{reading ? "Hide text" : "Transcript"}</span>
          </button>
        )}
      </div>
      <div className="mv-notes" hidden={!error && !message && !reading}>
        {error && (
          <p role="status">
            Audio unavailable. Try playing again
            {transcript ? " or read the transcript" : ""}.
          </p>
        )}
        {message && <small>{message}</small>}
        <div id={transcriptId} hidden={!reading}>
          {transcript && (includeTranscript || reading) && <p>{transcript}</p>}
        </div>
      </div>
    </div>
  );
}

/** The API sends loudness from 0 to 100; bars are drawn 3 to 20 px tall to fit the 23 px player. */
export function waveformBarPx(level: number) {
  const value = Number.isFinite(level) ? Math.min(100, Math.max(0, level)) : 0;
  return Math.round(3 + value * 0.17);
}

/** The voice note everyone may hear, or nothing: a private one never reaches these parts, for its author either. */
function publicVoice(post: Post) {
  const source = post.narrationVisibility === "public" ? safeMediaUrl(post.narration?.url) : undefined;
  return source && post.narration ? { source, narration: post.narration, words: post.narration.transcript?.trim() || undefined } : null;
}

/**
 * A post's public voice note. It plays as soon as the post is live, before its transcript is
 * ready (M-221, which changes M-018). `words="below"`: the page shows the transcript itself.
 */
export function PublicNarration({ post, words = "button" }: { post: Post; words?: "button" | "below" }) {
  const voice = publicVoice(post);
  if (!voice) return null;
  const { narration } = voice;
  return <>
    <NarrationPlayer audio={voice.source} seconds={narration.durationSeconds ?? 0} transcript={words === "button" ? voice.words : undefined} subject={post.caption || "this post"} waveform={narration.waveform?.length ? narration.waveform : undefined} includeTranscript />
    {!voice.words && <p className="mv-wait">{narration.transcriptPending ? "Transcript is being prepared" : "No transcript yet"}</p>}
  </>;
}

/** Longer than this, the words start with their first lines and Read more. */
const LONG_WORDS = 220;
/** The transcript of a public voice note, open on the post's own page. The whole text is always in the page (M-221). */
export function SpokenWords({ post }: { post: Post }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const words = publicVoice(post)?.words;
  if (!words) return null;
  const long = words.length > LONG_WORDS;
  return <section className="mv-words" aria-labelledby={id + "-title"}>
    <h2 id={id + "-title"}>In their own words</h2>
    <p id={id} className={long && !open ? "is-short" : undefined}>{words}</p>
    {long && <button type="button" className="ct-text-button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? "Show less" : "Read more"}<span className="sf-sr"> of what {post.author.displayName} says</span></button>}
  </section>;
}
