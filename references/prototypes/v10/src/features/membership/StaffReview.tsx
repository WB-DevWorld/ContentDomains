"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { hiddenCommercialPost } from "./post-policy";
import { hiddenPostIds } from "../activity/activity-store";
import { isBlocked } from "../account/follows";
import { useActor } from "@/features/account/useActor";
import { accountUrl, getActorId } from "@/features/account/actor";
import { ShopMarketSettings } from "../matlao/ShopMarketSettings";
import { PlaceReview } from "../studio/PlaceReview";
import ModerationQueue from "@/features/activity/ModerationQueue";
import {
  day,
  deadline,
  guaranteedImpressions,
  reviewCampaign,
  settlement,
  type Campaign,
  type ReviewRole,
} from "./model";
import { DeliveryPanel } from "./DeliveryPanel";
import AttributionLab from "./AttributionLab";
import { formatTime } from "./Common";
import { useCommercial, transact } from "./store";
import { demoRoles as roles, getStaffRole, setStaffRole } from "./staff-role";
export default function StaffReview() {
  const actor = useActor(),
    { state, error, ready } = useCommercial();
  const [role, setRole] = useState<(typeof roles)[number]>("Campaign reviewer");
  useEffect(() => {
    setStaffRole(actor.id, role);
    return () => setStaffRole(actor.id, null);
  }, [actor.id, role]);
  const [reason, explain] = useState(""),
    [notice, say] = useState(""),
    [busy, wait] = useState(false);
  const [simulate, simulateClose] = useState(false);
  const [views, setViews] = useState(500),
    [clicks, setClicks] = useState(15),
    [enquiries, setEnquiries] = useState(5);
  let example: string;
  try {
    const outcome = settlement(1000, views, clicks, enquiries);
    example =
      "Model event charges USD " +
      (outcome.spent / 1000).toFixed(3) +
      " · refund USD " +
      (outcome.refund / 1000).toFixed(3);
  } catch (e) {
    example = e instanceof Error ? e.message : "Review event counts.";
  }
  async function review(c: Campaign, action: "approve" | "decline" | "settle") {
    const now = Date.now();
    wait(true);
    say("");
    try {
      await transact((s) => {
        if (
          actor.id === "guest" ||
          getActorId() !== actor.id ||
          getStaffRole() !== role
        )
          throw new Error("Select a preview operator account.");
        const fresh = s.campaigns.find((row) => row.id === c.id);
        if (action === "approve" && fresh) {
          const p = fresh.post,
            owner = p.owner ?? "";
          if (
            hiddenCommercialPost(p.id, owner, !!p.published, hiddenPostIds()) ||
            isBlocked(owner, fresh.payer) ||
            (owner !== fresh.payer &&
              s.accounts[owner]?.allowPromotion === false)
          )
            throw new Error(
              "The posting account or a moderator has not approved this promotion.",
            );
        }
        const clock =
          action === "settle" && simulate
            ? Math.max(now, deadline(c) + 2 * day)
            : now;
        const result = reviewCampaign(
          s,
          c.id,
          role as ReviewRole,
          action,
          reason +
            (simulate && action === "settle"
              ? " (Simulated flight close.)"
              : ""),
          clock,
        );
        result.audit[result.audit.length - 1].operator = actor.name;
        return result;
      });
      say("Decision saved to the local audit history.");
      explain("");
    } catch (e) {
      say(e instanceof Error ? e.message : "Could not save the decision.");
    } finally {
      wait(false);
    }
  }
  if (actor.id === "guest")
    return (
      <section className="mb-section">
        <h2>Choose a preview operator</h2>
        <p>
          Roles on this screen are simulations. A production staff session
          requires server-verified privileges.
        </p>
        <Link href={accountUrl("/admin/")} className="mb-link">
          Choose an account
        </Link>
      </section>
    );
  const queue = state.campaigns.filter(
    (c) =>
      c.status === (role === "Finance reviewer" ? "Approved" : "In review"),
  );
  return (
    <>
      <section className="mb-section">
        <h2>Operator session</h2>
        <p>{actor.name} · Device-only role simulation</p>
        <label>
          Review role
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value as typeof role);
              say("");
              explain("");
              simulateClose(false);
            }}
          >
            {roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      </section>
      {role === "Geography editor" ? (
        <PlaceReview />
      ) : role === "Shop operator" ? (
        <ShopMarketSettings />
      ) : role === "Moderator" ? (
        <ModerationQueue />
      ) : role === "Editorial reviewer" ? (
        <section className="mb-section">
          <h2>Editorial planning</h2>
          <Link className="mb-link" href="/community/editorial/">
            Open editorial seed planner
          </Link>
        </section>
      ) : (
        <>
          <section className="mb-section">
            <h2>
              {role === "Finance reviewer"
                ? "Campaign reconciliation"
                : "Campaign review"}
            </h2>
            {queue.length === 0 && (
              <p>
                {role === "Finance reviewer"
                  ? "Approved flights appear here."
                  : "There are no campaigns awaiting review."}{" "}
                <Link className="mb-link" href="/promote/">
                  Open promotions
                </Link>
              </p>
            )}
            {queue.length > 0 && (
              <>
                <label>
                  Decision reason
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={reason}
                    onChange={(e) => explain(e.target.value)}
                  />
                </label>
                {role === "Finance reviewer" && (
                  <label className="mn-check">
                    <input
                      type="checkbox"
                      checked={simulate}
                      onChange={(e) => simulateClose(e.target.checked)}
                    />
                    Rehearse the end of the flight and its 48-hour
                    reconciliation window now.
                  </label>
                )}
              </>
            )}
            {queue.map((c) => (
              <article className="mb-campaign" key={c.id}>
                <h3>
                  <Link href={c.post.href}>{c.post.title}</Link>
                </h3>
                <p>
                  Paid for by {c.payerName} · Posted by {c.post.creator}
                </p>
                <p>
                  {c.country}
                  {c.area ? " · " + c.area : ""} · USD{" "}
                  {(c.budget / 1000).toFixed(2)} ·{" "}
                  {guaranteedImpressions(c.budget)} impression floor
                </p>
                <p>
                  Enquiry beneficiary ·{" "}
                  {c.beneficiary
                    ? (c.beneficiaryAccount?.name ?? c.post.creator)
                    : "None"}
                </p>
                {role === "Finance reviewer" ? (
                  <>
                    <p>
                      Delivery deadline {formatTime(deadline(c))}. If sample
                      delivery misses the floor, the full model budget is
                      refunded. Otherwise the unused balance is returned.
                    </p>
                    <DeliveryPanel campaign={c} operator={actor.id} />
                    <button
                      disabled={
                        busy ||
                        !ready ||
                        reason.trim().length < 3 ||
                        (!simulate && Date.now() < deadline(c) + 2 * day)
                      }
                      onClick={() => void review(c, "settle")}
                    >
                      Settle test flight and record result
                    </button>
                  </>
                ) : (
                  <div className="mb-actions">
                    <button
                      disabled={busy || !ready || reason.trim().length < 3}
                      onClick={() => void review(c, "approve")}
                    >
                      Approve flight
                    </button>
                    <button
                      disabled={busy || !ready || reason.trim().length < 3}
                      onClick={() => void review(c, "decline")}
                    >
                      Decline
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>
          {role === "Finance reviewer" && (
            <details className="mb-section">
              <summary>Check the proposed event prices</summary>
              <p>
                USD 1 model budget · USD 0.001 base price · 166 guaranteed
                impressions
              </p>
              {[
                ["Valid impressions", views, setViews],
                ["Click-only outcomes", clicks, setClicks],
                ["Enquiry outcomes", enquiries, setEnquiries],
              ].map(([label, value, update]) => (
                <label key={String(label)}>
                  {String(label)}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={Number.isNaN(value) ? "" : (value as number)}
                    onChange={(e) =>
                      (update as (v: number) => void)(e.target.valueAsNumber)
                    }
                  />
                </label>
              ))}
              <p role="status">{example}</p>
              <AttributionLab />
            </details>
          )}
          <section className="mb-section">
            <h2>Decision history</h2>
            {!state.audit.length && (
              <p>
                Campaign decisions will appear here with the reviewer and
                reason.
              </p>
            )}
            {state.audit
              .slice()
              .reverse()
              .map((a, i) => (
                <article className="mb-campaign" key={i}>
                  <strong>{a.campaign}</strong>
                  <p>
                    {a.before} → {a.after} · {a.reason}
                  </p>
                  <small>
                    {a.operator} · {a.role} · {formatTime(a.at)}
                  </small>
                </article>
              ))}
          </section>
        </>
      )}
      <p className="mb-status" role="status">
        {error || notice}
      </p>
    </>
  );
}
