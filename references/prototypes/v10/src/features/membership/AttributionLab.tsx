"use client";
import { useState } from "react";
import {
  admitImpression,
  attributeEvent,
  day,
  ledgerBalance,
  type ModelEvent,
} from "./model";
export default function AttributionLab() {
  const [events, setEvents] = useState<ModelEvent[]>([]);
  const [now, setNow] = useState(0);
  const [notice, say] = useState("");
  const { spent, reserved, available } = ledgerBalance(1000, events, now, true);
  const index = events.length - 1,
    current = events[index];
  function act(next: "impression" | "click" | "enquiry") {
    try {
      setEvents(
        next === "impression"
          ? admitImpression(1000, events, now, true)
          : attributeEvent(events, index, next, now, true),
      );
      say("");
    } catch (e) {
      say(e instanceof Error ? e.message : "The budget is exhausted.");
    }
  }
  return (
    <div className="mb-model">
      <h3>Rehearse a single-impression ledger</h3>
      <p>
        A USD 1 test budget reserves the worst possible charge until each
        impression’s attribution window ends.
      </p>
      <div className="mb-actions">
        <button type="button" onClick={() => act("impression")}>
          Add qualifying impression
        </button>
        <button
          type="button"
          disabled={
            !current ||
            current.outcome !== "impression" ||
            now >= current.at + day
          }
          onClick={() => act("click")}
        >
          Open sponsored post
        </button>
        <button
          type="button"
          disabled={
            !current || current.outcome === "enquiry" || now >= current.at + day
          }
          onClick={() => act("enquiry")}
        >
          Attribute beneficiary enquiry
        </button>
        <button
          type="button"
          disabled={!reserved}
          onClick={() => setNow(now + day)}
        >
          Close attribution window
        </button>
      </div>
      <dl className="mb-rows">
        <div>
          <dt>Model spend</dt>
          <dd>USD {(spent / 1000).toFixed(3)}</dd>
        </div>
        <div>
          <dt>Reserved</dt>
          <dd>USD {(reserved / 1000).toFixed(3)}</dd>
        </div>
        <div>
          <dt>Available</dt>
          <dd>USD {(available / 1000).toFixed(3)}</dd>
        </div>
      </dl>
      <small>
        {events.length} synthetic impressions. Results stay in this exercise.
      </small>
      <p role="status">{notice}</p>
    </div>
  );
}
