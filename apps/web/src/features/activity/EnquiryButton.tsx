"use client";
import Link from "next/link";
import { useState } from "react";
import { actorStorageKey, requireActor } from "../account/actor";
import { useActor } from "../account/useActor";
import { createEnquiry, type OfferSnapshot } from "./activity-store";
import "../account/account.css";
export function EnquiryButton({ offer }: { offer: OfferSnapshot }) {
  const actor = useActor();
  const [open, setOpen] = useState(false),
    [text, setText] = useState(""),
    [id, setId] = useState(""),
    [info, setInfo] = useState("");
  const draftKey = actorStorageKey(
    "mane-atlas:inquiries:v1:" + (offer.postSlug ?? "profile") + ":" + offer.id,
  );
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
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const result = createEnquiry(offer, text);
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
            }
          }}
        >
          <label>
            Message to {offer.providerName}
            <textarea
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
            <button className="ac-button" disabled={!text.trim()}>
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
            if (!requireActor()) return;
            try {
              setText(localStorage.getItem(draftKey) ?? "");
            } catch {}
            setOpen(true);
          }}
        >
          Enquire
        </button>
      )}
    </div>
  );
}
