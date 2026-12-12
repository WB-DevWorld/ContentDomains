"use client";
import { useState } from "react";
import { getActorId } from "../account/actor";
import { getStaffRole } from "./staff-role";
import { addDelivery, campaignBalance } from "./campaign-ledger";
import type { Campaign } from "./model";
import { transact } from "./store";
import { formatTime } from "./Common";

export function DeliveryReceipt({ campaign }: { campaign: Campaign }) {
  const totals = campaignBalance(campaign, Date.now());
  const settled = campaign.status === "Settled";
  const funds = (units: number) => "USD " + (units / 1000).toFixed(3);
  return (
    <div className="mb-model">
      <strong>Simulated delivery ledger</strong>
      <p>
        {totals.impressions} qualifying impressions · {totals.clicks} click-only
        outcomes · {totals.enquiries} beneficiary enquiries
      </p>
      <p>
        Assessed charges {funds(totals.spent)} · Reserved{" "}
        {funds(settled ? 0 : totals.reserved)} ·{" "}
        {settled
          ? "Retained " + funds(campaign.budget - (campaign.refund ?? 0))
          : "Available " + funds(totals.available)}
      </p>
      {!!campaign.delivery?.length && (
        <details>
          <summary>
            Recorded sample batches ({campaign.delivery.length})
          </summary>
          <ul>
            {campaign.delivery.map((b) => (
              <li key={b.id}>
                {formatTime(b.at)} · {b.reviewer} · {b.impressions} impressions,{" "}
                {b.clicks} click-only, {b.enquiries} enquiries · {b.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
export function DeliveryPanel({
  campaign,
  operator,
}: {
  campaign: Campaign;
  operator: string;
}) {
  const [impressions, views] = useState("0"),
    [clicks, opens] = useState("0"),
    [enquiries, threads] = useState("0"),
    [reason, explain] = useState(""),
    [notice, say] = useState(""),
    [busy, wait] = useState(false);
  async function save() {
    wait(true);
    say("");
    try {
      const now = Date.now(),
        id = crypto.randomUUID();
      await transact((s) => {
        if (getStaffRole() !== "Finance reviewer" || getActorId() !== operator)
          throw new Error("Choose the finance review role again.");
        const c = s.campaigns.find((item) => item.id === campaign.id);
        if (!c) throw new Error("Campaign unavailable.");
        const beneficiaryId = c.beneficiaryAccount?.id ?? c.post.owner;
        const updated = addDelivery(
          c,
          {
            id,
            reviewer: operator,
            at: now,
            impressions: Number(impressions),
            clicks: Number(clicks),
            enquiries: Number(enquiries),
            beneficiaryId: c.beneficiary ? beneficiaryId : undefined,
            reason: reason.trim(),
          },
          now,
        );
        return {
          ...s,
          campaigns: s.campaigns.map((item) =>
            item.id === c.id ? updated : item,
          ),
        };
      });
      say("Sample delivery recorded on this campaign.");
      views("0");
      opens("0");
      threads("0");
      explain("");
    } catch (e) {
      say(e instanceof Error ? e.message : "Could not save this batch.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <DeliveryReceipt campaign={campaign} />
      <details className="mb-model">
        <summary>Record simulated qualifying delivery</summary>
        <p>
          Enter a batch of already-qualified sample impressions. Each impression
          has one highest outcome. These entries affect this local campaign’s
          settlement. Actual visits are excluded.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Qualifying impressions
            <input
              required
              type="number"
              min="1"
              step="1"
              value={impressions}
              onChange={(e) => views(e.target.value)}
            />
          </label>
          <label>
            Click-only outcomes
            <input
              required
              type="number"
              min="0"
              step="1"
              value={clicks}
              onChange={(e) => opens(e.target.value)}
            />
          </label>
          {campaign.beneficiary && (
            <label>
              New enquiries to{" "}
              {campaign.beneficiaryAccount?.name ?? campaign.post.creator}
              <input
                required
                type="number"
                min="0"
                step="1"
                value={enquiries}
                onChange={(e) => threads(e.target.value)}
              />
            </label>
          )}
          <label>
            Sample batch note
            <input
              required
              minLength={3}
              maxLength={240}
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>
            Record batch
          </button>
        </form>
        <p role="status">{notice}</p>
      </details>
    </>
  );
}
