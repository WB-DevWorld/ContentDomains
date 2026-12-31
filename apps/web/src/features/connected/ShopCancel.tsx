"use client";
import { useEffect, useRef, useState } from "react";

/** Cancelling an order that is not paid yet, asked once more before it happens (M-224). */
export default function CancelOrder({ busy, cancel }: { busy: boolean; cancel(): void }) {
  const [asking, setAsking] = useState(false);
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (asking) question.current?.focus(); }, [asking]);
  if (!asking) return <button type="button" className="shp-cancel" disabled={busy} onClick={() => setAsking(true)}>Cancel order</button>;
  return <div role="group" aria-label="Cancel this order?" className="shp-cancel-ask">
    <p ref={question} tabIndex={-1}><strong>Cancel this order?</strong> Its items go back to your bag.</p>
    <button type="button" disabled={busy} onClick={cancel}>{busy ? "Cancelling…" : "Yes, cancel order"}</button>
    <button type="button" disabled={busy} onClick={() => setAsking(false)}>Keep my order</button>
  </div>;
}
