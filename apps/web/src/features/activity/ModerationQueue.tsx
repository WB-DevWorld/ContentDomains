"use client";
import { useState } from "react";
import { allReports, reviewReport } from "./activity-store";
import { useActivity } from "./useActivity";
import "../account/account.css";
// The staff preview renders this component only for roles with report-review access.
export default function ModerationQueue() {
  const ready = useActivity();
  const [hide, setHide] = useState<Record<string, boolean>>({});
  const reports = ready ? allReports() : [];
  const [drafts, setDrafts] = useState<Record<string, string>>({}),
    [message, setMessage] = useState("");
  return (
    <section className="ac-list">
      <h2>Report review</h2>
      {!reports.length && <p>No reports to review on this device.</p>}
      {reports.map((r) => (
        <article key={r.id} className="ac-card">
          <small>
            {r.kind} · {r.state} · {r.id.slice(0, 8)}
          </small>
          <h3>{r.label}</h3>
          <p>{r.reason}</p>
          {r.detail && <p>{r.detail}</p>}
          {r.appeal && <p>Review request · {r.appeal}</p>}
          {r.decision && <p>Last decision · {r.decision}</p>}
          {r.state !== "Reviewed" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  reviewReport(
                    r.id,
                    drafts[r.id] ?? "",
                    hide[r.id] ?? r.hidden ?? r.hidePost ?? false,
                  );
                  setMessage("Decision saved to the reporter’s receipt.");
                } catch (e) {
                  setMessage(
                    e instanceof Error
                      ? e.message
                      : "Review could not be saved.",
                  );
                }
              }}
            >
              {(r.kind === "post" || r.kind === "comment") && (
                <label>
                  <span>
                    <input
                      type="checkbox"
                      checked={hide[r.id] ?? r.hidden ?? r.hidePost ?? false}
                      onChange={(e) =>
                        setHide({ ...hide, [r.id]: e.target.checked })
                      }
                    />{" "}
                    Hide this {r.kind} in the preview
                  </span>
                </label>
              )}
              <label>
                Decision visible to reporter
                <textarea
                  value={drafts[r.id] ?? ""}
                  maxLength={800}
                  required
                  onChange={(e) =>
                    setDrafts({ ...drafts, [r.id]: e.target.value })
                  }
                />
              </label>
              <button className="ac-button">Complete review</button>
            </form>
          )}
        </article>
      ))}
      <p role="status">{message}</p>
    </section>
  );
}
