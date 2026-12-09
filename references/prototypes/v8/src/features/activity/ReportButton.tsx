"use client";
import Link from "next/link";
import { useState } from "react";
import { requireActor, getActorId } from "../account/actor";
import { ownBlocks, setBlocked } from "../account/follows";
import { reportReasons, submitReport, type ReportKind } from "./activity-store";
import "../account/account.css";
export function ReportButton({
  kind,
  targetId,
  label,
  ownerId,
  compact,
}: {
  kind: ReportKind;
  targetId: string;
  label: string;
  ownerId?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [reason, choose] = useState(""),
    [detail, setDetail] = useState(""),
    [receipt, setReceipt] = useState(""),
    [info, setInfo] = useState("");
  const [blocked, setBlockState] = useState(false);
  if (receipt)
    return (
      <span className="ac-receipt" role="status">
        Report received ·{" "}
        <Link href="/activity/?tab=reports">View receipt</Link>
      </span>
    );
  return (
    <div className={compact ? "ac-report ac-compact" : "ac-report"}>
      <button
        type="button"
        className="ac-sub"
        aria-label={"Report or block " + kind + " · " + label}
        aria-expanded={open}
        onClick={() => {
          if (requireActor()) {
            setOpen(!open);
            setBlockState(ownerId ? ownBlocks().includes(ownerId) : false);
          }
        }}
      >
        {compact ? "•••" : "Report"}
      </button>
      {open && (
        <div className="ac-report-fields">
          <strong>Report {label}</strong>
          <label>
            Reason
            <select value={reason} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose a reason</option>
              {reportReasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <label>
            Additional details (optional)
            <textarea
              rows={2}
              maxLength={1200}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
            />
          </label>
          <div className="ac-chips">
            <button
              type="button"
              className="ac-button"
              disabled={!reason}
              onClick={() => {
                try {
                  setReceipt(
                    submitReport(kind, targetId, label, reason, detail),
                  );
                } catch (e) {
                  setInfo(
                    e instanceof Error ? e.message : "Could not save report.",
                  );
                }
              }}
            >
              Submit report
            </button>
            {ownerId && ownerId !== getActorId() && (
              <button
                type="button"
                onClick={() => {
                  try {
                    setBlocked(ownerId, !blocked);
                    setBlockState(!blocked);
                    setInfo(
                      blocked ? "Account unblocked." : "Account blocked.",
                    );
                  } catch {
                    setInfo("Could not save this change.");
                  }
                }}
              >
                {blocked ? "Unblock account" : "Block account"}
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          <small role="status">{info}</small>
        </div>
      )}
    </div>
  );
}
