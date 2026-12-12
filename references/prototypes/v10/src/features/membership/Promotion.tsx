"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { accountUrl, getActorId, requireActor } from "@/features/account/actor";
import { useActor } from "@/features/account/useActor";
import { availableBeneficiaries, beneficiaryKey } from "./beneficiaries";
import { DeliveryReceipt } from "./DeliveryPanel";
import { hiddenCommercialPost } from "./post-policy";
import { hiddenPostIds } from "../activity/activity-store";
import { listingChange } from "../listings/storage";
import { fineAreas } from "../matlao/policy";
import { usePostOptions } from "./post-options";
import {
  campaignBudget,
  day,
  deadline,
  guaranteedImpressions,
  type Campaign,
} from "./model";
import { formatTime } from "./Common";
import { transact, useCommercial } from "./store";
const countries = { GH: "Ghana", NG: "Nigeria", US: "United States" } as const;
export default function Promotion() {
  const actor = useActor(),
    posts = usePostOptions(),
    { state, error, ready } = useCommercial();
  const [selected, select] = useState("");
  const [country, setCountry] = useState<keyof typeof countries>("GH");
  const [area, setArea] = useState("");
  const [budget, setBudget] = useState("5");
  const [selectedBeneficiary, selectBeneficiary] = useState("");
  const [, refreshPlacements] = useState(0);
  useEffect(() => {
    const refresh = () => refreshPlacements((n) => n + 1);
    window.addEventListener(listingChange, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(listingChange, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  const [busy, wait] = useState(false);
  const [notice, say] = useState("");
  const units = campaignBudget(budget);
  const invalidBudget = units === null;
  const post = posts.find((p) => p.id === selected) ?? posts[0];
  const choices = availableBeneficiaries(post);
  const beneficiary = choices.find(
    (b) => beneficiaryKey(b) === selectedBeneficiary,
  );
  const permitted =
    post && (post.own || state.accounts[post.owner]?.allowPromotion !== false);
  const campaigns = state.campaigns
    .filter((c) => c.payer === actor.id)
    .slice()
    .reverse();
  useEffect(() => {
    select(new URLSearchParams(location.search).get("post") ?? "");
  }, []);
  async function run(fn: () => Promise<unknown>, success: string) {
    if (!requireActor()) return;
    wait(true);
    say("");
    try {
      await fn();
      say(success);
    } catch (e) {
      say(e instanceof Error ? e.message : "Could not save the change.");
    } finally {
      wait(false);
    }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!post || invalidBudget || !permitted) return;
    void run(
      () =>
        transact((s) => {
          if (
            hiddenCommercialPost(
              post.id,
              post.owner,
              !!post.published,
              hiddenPostIds(),
            ) ||
            getActorId() !== actor.id ||
            (!post.own && s.accounts[post.owner]?.allowPromotion === false)
          )
            throw new Error("The account or posting permission changed.");
          const recipient = availableBeneficiaries(post).find(
            (b) => beneficiaryKey(b) === selectedBeneficiary,
          );
          if (selectedBeneficiary && !recipient)
            throw new Error("The selected beneficiary is no longer eligible.");
          const record: Campaign = {
            id: crypto.randomUUID(),
            payer: actor.id,
            payerName: actor.name,
            post,
            country,
            area,
            budget: units,
            beneficiary: !!recipient,
            beneficiaryAccount: recipient,
            status: "In review",
            created: Date.now(),
          };
          return { ...s, campaigns: [...s.campaigns, record] };
        }),
      "Campaign submitted to the device review queue.",
    );
  }
  return (
    <>
      <section className="mb-section">
        <h2>Campaign preview</h2>
        <p>
          Rehearse a seven-day flight with a model USD budget. The proposed rate
          is USD 0.001 per qualifying impression. No funds are collected.
        </p>
        <form onSubmit={submit}>
          <label>
            Social post
            <select
              value={post?.id ?? ""}
              onChange={(e) => {
                select(e.target.value);
                selectBeneficiary("");
              }}
            >
              {posts.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.title} · {p.creator}
                </option>
              ))}
            </select>
          </label>
          {post && (
            <div className="mb-post">
              {post.image && <img alt="" src={post.image} />}
              <div>
                <strong>{post.title}</strong>
                <br />
                <small>
                  Created by {post.creator} · {post.area}
                </small>
              </div>
            </div>
          )}
          <div className="mn-inline">
            <label>
              Audience country
              <select
                required
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value as keyof typeof countries);
                  setArea("");
                }}
              >
                {Object.entries(countries).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Audience locality
              <select value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">Countrywide</option>
                {fineAreas[country].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Total model budget (USD)
            <input
              required
              type="number"
              min="1"
              step=".01"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </label>
          <label>
            Enquiry beneficiary
            <select
              value={beneficiary ? selectedBeneficiary : ""}
              onChange={(e) => selectBeneficiary(e.target.value)}
            >
              <option value="">No enquiry attribution</option>
              {choices.map((b) => (
                <option key={beneficiaryKey(b)} value={beneficiaryKey(b)}>
                  {b.name} · {b.listingName ?? "Original poster"}
                </option>
              ))}
            </select>
          </label>
          {!invalidBudget && (
            <div className="mb-model">
              <strong>
                {guaranteedImpressions(units ?? 0).toLocaleString()} minimum
                qualifying impressions
              </strong>
              <p>
                Proposed full refund if delivery misses this floor. If met,
                unused budget is refunded. Click-only outcomes cost four base
                units{beneficiary ? " and qualifying enquiries cost six" : ""}.
              </p>
            </div>
          )}
          {!permitted && (
            <p role="status">
              The person who shared this post has turned off promotion.
            </p>
          )}
          {actor.id === "guest" ? (
            <Link className="mb-link" href={accountUrl("/promote/")}>
              Choose an account to submit a campaign
            </Link>
          ) : (
            <button
              disabled={busy || !ready || invalidBudget || !permitted}
              type="submit"
            >
              Submit test campaign
            </button>
          )}
        </form>
      </section>
      {actor.id !== "guest" && (
        <>
          <section className="mb-section">
            <h2>Your campaigns</h2>
            {!campaigns.length && <p>No campaigns yet.</p>}
            {campaigns.map((c) => (
              <article className="mb-campaign" key={c.id}>
                <strong>{c.post.title}</strong>
                <p className="mb-status">
                  {c.status} · USD {(c.budget / 1000).toFixed(2)} ·{" "}
                  {c.area || c.country}
                </p>
                <p>
                  {c.start
                    ? "Delivery deadline " + formatTime(deadline(c))
                    : "Submitted " + formatTime(c.created)}
                  {c.reason ? " · " + c.reason : ""}
                </p>
                {(c.status === "Approved" || c.status === "Settled") && (
                  <DeliveryReceipt campaign={c} />
                )}
                {c.status === "Settled" && (
                  <p>
                    Simulated refund · USD {((c.refund ?? 0) / 1000).toFixed(3)}
                  </p>
                )}
                {c.status === "Approved" &&
                  !c.extended &&
                  Date.now() >= deadline(c) &&
                  Date.now() < deadline(c) + 2 * day && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            transact((s) => {
                              const fresh = s.campaigns.find(
                                (v) => v.id === c.id,
                              );
                              const now = Date.now();
                              if (
                                !fresh ||
                                fresh.payer !== getActorId() ||
                                fresh.extended ||
                                fresh.status !== "Approved" ||
                                now < deadline(fresh) ||
                                now >= deadline(fresh) + 2 * day
                              )
                                throw new Error(
                                  "The extension window has closed.",
                                );
                              return {
                                ...s,
                                campaigns: s.campaigns.map((v) =>
                                  v.id === c.id ? { ...v, extended: true } : v,
                                ),
                              };
                            }),
                          "Extended seven days at the same budget.",
                        )
                      }
                    >
                      Extend seven days at the same budget
                    </button>
                  )}
              </article>
            ))}
          </section>
          <section className="mb-section">
            <h2>Permission from the posting account</h2>
            <label className="mn-check">
              <input
                type="checkbox"
                checked={state.accounts[actor.id]?.allowPromotion !== false}
                disabled={busy || !ready}
                onChange={(e) => {
                  const allowed = e.target.checked;
                  void run(
                    () =>
                      transact((s) => {
                        if (getActorId() !== actor.id)
                          throw new Error("Choose your account again.");
                        return {
                          ...s,
                          accounts: {
                            ...s.accounts,
                            [actor.id]: {
                              ...s.accounts[actor.id],
                              allowPromotion: allowed,
                            },
                          },
                        };
                      }),
                    "Promotion permission updated.",
                  );
                }}
              />
              Allow other members to promote my posts.
            </label>
            <p>
              Turning this off removes third-party sponsored placements from
              discovery.
            </p>
          </section>
        </>
      )}
      <p role="status" className="mb-status">
        {error || notice}
      </p>
    </>
  );
}
