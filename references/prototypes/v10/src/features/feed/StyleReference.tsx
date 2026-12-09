"use client";

import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useLowData } from "@/components/Media";
import type { Look } from "@/data/catalog";
import { framesFor } from "./PostMedia";
import { photoShare, referenceAngle } from "./style-reference";
import "./style-reference.css";

type Props = { look: Look; initialFrame?: number; onDismiss?: () => void };

// The social share action mounts this dialog directly. A standalone trigger
// remains available to consumers that don't manage a share panel.
export default function StyleReference({
  look,
  initialFrame = 0,
  onDismiss,
}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {!onDismiss && (
        <button
          type="button"
          className="srx-trigger"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          Share post
        </button>
      )}
      {(onDismiss || open) && (
        <PhotoDialog
          look={look}
          initialFrame={initialFrame}
          onDismiss={onDismiss ?? (() => setOpen(false))}
        />
      )}
    </>
  );
}

function PhotoDialog({ look, initialFrame, onDismiss }: Required<Props>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const manual = useRef<HTMLTextAreaElement>(null);
  const title = useId();
  const frames = framesFor(look);
  const [index, setIndex] = useState(frames[initialFrame] ? initialFrame : 0);
  const [note, setNote] = useState("");
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [manualText, setManualText] = useState("");
  const { enabled } = useLowData();
  const frame = frames[index];

  useEffect(() => {
    setNativeAvailable(typeof navigator.share === "function");
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (manualText) {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [manualText]);

  function reset() {
    setFeedback("");
    setManualText("");
  }

  async function share(action: "native" | "link" | "caption") {
    const data = photoShare(
      look,
      index,
      frames.length,
      note,
      process.env.NEXT_PUBLIC_SITE_URL || window.location.origin,
    );
    const content =
      action === "link" ? data.url : [data.text, data.url].join("\n");
    reset();
    setBusy(true);
    try {
      if (action === "native") {
        await navigator.share(data);
        dialog.current?.close();
      } else {
        await navigator.clipboard.writeText(content);
        setFeedback(
          action === "link"
            ? "Link copied."
            : "Caption and link copied.",
        );
      }
    } catch (error) {
      if (action === "native") {
        if (!(error instanceof Error && error.name === "AbortError")) {
          setFeedback(
            "Sharing is unavailable. You can still copy the link or caption.",
          );
        }
      } else {
        setFeedback("Clipboard unavailable. Select and copy the text below.");
        setManualText(content);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="srx-dialog"
      aria-labelledby={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onClose={onDismiss}
    >
      <button
        type="button"
        className="srx-close"
        aria-label="Close share panel"
        onClick={() => dialog.current?.close()}
      >
        <Icon name="x" size={22} />
      </button>
      <div className="srx-layout">
        <div className="srx-photo">
          <img
            src={enabled ? frame.src.replace(/\.webp$/, "-sm.webp") : frame.src}
            alt={frame.alt}
          />
        </div>
        <div className="srx-info">
          <h2 id={title}>{frames.length > 1 ? "Share a photo" : "Share post"}</h2>
          <p className="srx-title">{look.title}</p>
          <p>
            Posted by {look.maker} · {look.area}, {look.country}
          </p>
          <p className="srx-disclosure">AI-generated concept</p>
          {frames.length > 1 && (
            <div className="srx-pages" role="group" aria-label="Choose a photo">
              <span aria-live="polite">
                {referenceAngle(look, index, frames.length)}
              </span>
              {frames.map((item, i) => (
                <button
                  type="button"
                  key={item.src}
                  aria-pressed={i === index}
                  aria-label={referenceAngle(look, i, frames.length)}
                  disabled={busy}
                  onClick={() => {
                    setIndex(i);
                    reset();
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
          <label className="srx-label">
            Add a note <span>Optional</span>
            <textarea
              rows={2}
              value={note}
              maxLength={400}
              autoComplete="off"
              disabled={busy}
              placeholder="This made me think of you…"
              onChange={(event) => {
                setNote(event.target.value);
                reset();
              }}
            />
          </label>
          <div className="srx-actions">
            <button type="button" disabled={busy} onClick={() => share("link")}>
              Copy link
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => share("caption")}
            >
              Copy with caption
            </button>
            {nativeAvailable && (
              <button
                type="button"
                className="srx-native"
                disabled={busy}
                onClick={() => share("native")}
              >
                Share via…
              </button>
            )}
          </div>
          <div className="srx-help" role="status">
            {feedback ||
              "Your note goes in the caption only. Closing clears it."}
          </div>
          {manualText && (
            <textarea
              ref={manual}
              rows={5}
              readOnly
              aria-label="Text to copy manually"
              value={manualText}
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
