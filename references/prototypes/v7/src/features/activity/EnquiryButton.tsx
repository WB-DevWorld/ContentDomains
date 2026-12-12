"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  composePath,
  finishContinuation,
  readComposeIntent,
  revealComposer,
} from "../account/continuation";
import { actorStorageKey, requireActor } from "../account/actor";
import { useActor } from "../account/useActor";
import { sendEnquiry, type OfferSnapshot } from "./activity-store";
import "../account/account.css";
export function EnquiryButton({
  offer,
  postPath,
}: {
  offer: OfferSnapshot;
  postPath?: string;
}) {
  const actor = useActor();
  const [open, setOpen] = useState(false),
    [text, setText] = useState(""),
    [id, setId] = useState(""),
    [info, setInfo] = useState("");
  const draftKey = actorStorageKey(
    "mane-atlas:inquiries:v1:" + (offer.postSlug ?? "profile") + ":" + offer.id,
  );
  const [busy, setBusy] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const focusAfterReturn = useRef(false);

  useEffect(() => {
    if (actor.id === "guest") return;
    const intent = readComposeIntent(location.search);
    if (
      intent?.kind !== "enquiry" ||
      intent.provider !== offer.providerId ||
      intent.offer !== offer.id
    )
      return;
    finishContinuation();
    if (actor.id === offer.providerId) return;
    try {
      setText(localStorage.getItem(draftKey) ?? "");
    } catch {
      setText("");
    }
    focusAfterReturn.current = true;
    setOpen(true);
  }, [actor.id, offer.providerId, offer.id, draftKey]);
  useEffect(() => {
    if (!open || !focusAfterReturn.current) return;
    focusAfterReturn.current = false;
    revealComposer(textarea.current);
  }, [open]);
  if (actor.id === offer.providerId)
    return (
      <Link className="ac-text" href="/activity/?tab=enquiries">
        Your enquiries
      </Link>
    );
  if (id)
    return (
      <p role="status">
        {info}{" "}
        <Link
          className="ac-text"
          href={"/activity/?thread=" + encodeURIComponent(id)}
        >
          Open enquiry
        </Link>
      </p>
    );
  return (
    <div className="ac-inquire">
      {open ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            setBusy(true);
            try {
              const result = await sendEnquiry(offer, text);
              setId(result.id);
              setInfo(
                result.existing
                  ? "You already have an enquiry for this offering."
                  : "Enquiry sent in this preview.",
              );
              try {
                if (result.existing) localStorage.setItem(draftKey, text);
                else localStorage.removeItem(draftKey);
              } catch {}
            } catch (error) {
              setInfo(
                error instanceof Error
                  ? error.message
                  : "Could not save the enquiry.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Message to {offer.providerName}
            <textarea
              ref={textarea}
              required
              autoFocus
              rows={3}
              maxLength={800}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <small>
            This thread stays in the preview. The provider’s demo account can
            reply in Activity.
          </small>
          <div className="ac-chips">
            <button className="ac-button" disabled={busy || !text.trim()}>
              Send enquiry
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.setItem(draftKey, text);
                  setInfo("Draft saved.");
                } catch {
                  setInfo("This browser could not save the draft.");
                }
              }}
            >
              Save draft
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          <p role="status">{info}</p>
        </form>
      ) : (
        <button
          type="button"
          className="ac-button"
          onClick={() => {
            const path =
              postPath ??
              "/listings/?profile=" + encodeURIComponent(offer.providerId);
            if (
              !requireActor(
                composePath(path, {
                  kind: "enquiry",
                  provider: offer.providerId,
                  offer: offer.id,
                }),
              )
            )
              return;
            try {
              setText(localStorage.getItem(draftKey) ?? "");
            } catch {
              setText("");
            }
            setOpen(true);
          }}
        >
          Enquire
        </button>
      )}
    </div>
  );
}
