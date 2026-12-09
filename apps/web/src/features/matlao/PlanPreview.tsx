"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useActor } from "@/features/account/useActor";
import { accountUrl, getActorId, setActorPlan } from "@/features/account/actor";
import { plans, type Plan } from "./policy";
import AttachmentExample from "../membership/AttachmentExample";
import {
  activationIssue,
  changeQuote,
  allowances,
  day,
  dueAt,
  effectivePlan,
  intervals,
  planFeatures,
  price,
  reminders,
  renewalQuote,
  recentAppearances,
  type Interval,
  type Member,
} from "../membership/model";
import { transact, useCommercial } from "../membership/store";
import { formatTime } from "../membership/Common";
import { usePostOptions } from "../membership/post-options";

export default function PlanPreview() {
  const actor = useActor();
  const { state, error, ready } = useCommercial();
  const [interval, chooseInterval] = useState<Interval>("Monthly");
  const [plan, choosePlan] = useState<Plan>("Plus");
  const [notice, say] = useState("");
  const [busy, wait] = useState(false);
  const [dayOffset, setDayOffset] = useState(0);
  const [selected, select] = useState("");
  const member = state.accounts[actor.id] ?? {};
  const m = member.membership;
  const now = Date.now();
  const current = m ? effectivePlan(m, now) : actor.plan;
  const due = m ? dueAt(m) : undefined;
  const isGuest = actor.id === "guest";
  const own = usePostOptions().filter(
    (p) => p.own && p.published && p.published + day > now,
  );
  const post = own.find((p) => p.id === selected) ?? own[0];
  const features = member.features ?? [];
  const recent = features[features.length - 1];
  const active = recent && recent.at + day > now;
  const candidateIndex = plans.indexOf(plan);
  const changeTier = plans.indexOf(current) < candidateIndex;
  const intervalIssue = !!m && m.interval !== interval;
  const amount = intervalIssue ? 0 : changeQuote(m, plan, interval, now).amount;
  useEffect(() => {
    if (ready && m && current !== actor.plan && getActorId() === actor.id)
      setActorPlan(current);
  }, [ready, m, current, actor.plan, actor.id]);
  async function save(fn: (old: Member) => Member, message: string) {
    wait(true);
    say("");
    try {
      const updated = await transact((s) => {
        if (getActorId() !== actor.id || actor.id === "guest")
          throw new Error("Choose an account before making changes.");
        const old = s.accounts[actor.id] ?? {};
        if (JSON.stringify(old.membership) !== JSON.stringify(m))
          throw new Error(
            "The membership changed. Review the current terms and try again.",
          );
        return { ...s, accounts: { ...s.accounts, [actor.id]: fn(old) } };
      });
      const next = updated.accounts[actor.id].membership;
      if (next && getActorId() === actor.id) {
        localStorage.setItem(
          "matlao:membership-term:" + actor.id,
          JSON.stringify({
            plan: next.plan,
            end: dueAt(next) + (next.scheduledFree ? 0 : 7 * day),
          }),
        );
        setActorPlan(effectivePlan(next, Date.now()));
      }
      say(message);
    } catch (e) {
      say(e instanceof Error ? e.message : "Could not save this change.");
    } finally {
      wait(false);
    }
  }
  function change() {
    if (!changeTier || intervalIssue) return;
    const billing = changeQuote(m, plan, interval, Date.now()).membership;
    void save(
      (old) => ({ ...old, membership: billing }),
      plan + " is active on this device.",
    );
  }
  return (
    <>
      <section className="mb-section">
        <h2>{isGuest ? "Explore the plans" : actor.name + " · " + current}</h2>
        <p>
          Ghana pilot prices and allowances are proposals. Membership changes
          here use a simulated payment on this device.
        </p>
        <div className="mb-tabs" aria-label="Billing interval">
          {intervals.map((v) => (
            <button
              key={v}
              aria-pressed={interval === v}
              onClick={() => chooseInterval(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <label>
          Compare a plan
          <select
            value={plan}
            onChange={(e) => choosePlan(e.target.value as Plan)}
          >
            {plans.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <h3>
          {plan} · GHS {price(plan, interval).toLocaleString()}{" "}
          {interval.toLowerCase()}
        </h3>
        <p>{planFeatures[plan]}</p>
        <details>
          <summary>View {plan} allowances</summary>
          <dl className="mb-rows">
            {allowances.map((row) => (
              <div key={row[0]}>
                <dt>{row[0]}</dt>
                <dd>{row[candidateIndex + 1]}</dd>
              </div>
            ))}
          </dl>
        </details>
        {isGuest ? (
          <Link className="mb-link" href={accountUrl("/plans/")}>
            Choose an account to manage membership
          </Link>
        ) : (
          <>
            {changeTier ? (
              <>
                {intervalIssue ? (
                  <p>
                    Use your current {m?.interval.toLowerCase()} interval to
                    keep your billing anniversary.
                  </p>
                ) : (
                  <button disabled={busy || !ready} onClick={change}>
                    Simulate payment of GHS {amount} for {plan}
                  </button>
                )}
              </>
            ) : plan === "Free" && current !== "Free" ? (
              <button
                disabled={busy || !ready || !!m?.scheduledFree}
                onClick={() =>
                  void save(
                    (old) => ({
                      ...old,
                      membership: {
                        ...(m ?? {
                          plan: current,
                          interval,
                          anchor: now,
                          paidPeriods: 1,
                        }),
                        scheduledFree: true,
                      },
                    }),
                    "Free is scheduled for the end of this period.",
                  )
                }
              >
                {m?.scheduledFree
                  ? "Free scheduled"
                  : "Switch to Free at period end"}
              </button>
            ) : (
              <p className="mb-note">
                {plan === current
                  ? "Your current plan."
                  : "Compare this plan’s allowances above."}
              </p>
            )}
          </>
        )}
      </section>
      {!isGuest && m && due && (
        <section className="mb-section">
          <h2>Billing period</h2>
          <p>
            {m.scheduledFree ? "Free begins" : "Renewal due"}{" "}
            <strong>{formatTime(due)}</strong>. Your billing anniversary stays
            anchored to {formatTime(m.anchor)}.
          </p>
          {m.scheduledFree ? (
            <button
              disabled={busy || now >= due}
              onClick={() =>
                void save(
                  (old) => ({
                    ...old,
                    membership: { ...m, scheduledFree: false },
                  }),
                  "Scheduled change cancelled.",
                )
              }
            >
              Keep membership
            </button>
          ) : (
            <>
              <p>
                Next period through {formatTime(renewalQuote(m, now).ends)}.
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  void save(
                    (old) => ({
                      ...old,
                      membership: {
                        ...m,
                        paidPeriods: renewalQuote(m, Date.now()).nextPeriod,
                      },
                    }),
                    "Simulated renewal recorded.",
                  )
                }
              >
                Simulate renewal · GHS {renewalQuote(m, now).amount}
              </button>
            </>
          )}
          <details>
            <summary>Preview an unpaid renewal</summary>
            <label>
              Days relative to renewal
              <select
                value={dayOffset}
                onChange={(e) => setDayOffset(Number(e.target.value))}
              >
                {[...reminders, 30].map((v) => (
                  <option key={v} value={v}>
                    {v === 0
                      ? "Due date"
                      : v < 0
                        ? Math.abs(v) + " days before"
                        : v + " days after"}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {dayOffset < 0
                ? "Upcoming renewal reminder."
                : dayOffset < 7
                  ? "Benefits remain available during the seven-day payment grace period."
                  : dayOffset < 30
                    ? "After payment reconciliation, Free applies. Paid attachments and services enter retention."
                    : "The proposed retention policy requires an itemized review of overages, private assets and dependencies before deletion."}
            </p>
            <small>
              Scenario only. The preview sends no reminders and deletes no
              material.
            </small>
          </details>
        </section>
      )}
      {!isGuest && (
        <section className="mb-section">
          <h2>Featured members</h2>
          <p>
            Max and Ultra creators can place a newly published post in a 24-hour
            discovery rotation. Each activation uses one new post. Audience
            exposure varies by locality.
          </p>
          {active && (
            <>
              <p>Current eligibility ends {formatTime(recent.at + day)}.</p>
              <small>
                {recentAppearances(member.appearances ?? [], now).length}{" "}
                qualified local appearances in the last seven days ·{" "}
                {
                  new Set(
                    recentAppearances(member.appearances ?? [], now).map(
                      (v) => v.viewer,
                    ),
                  ).size
                }{" "}
                distinct preview viewers · {member.opens ?? 0} total local
                opens.
              </small>
            </>
          )}
          {own.length > 0 && (
            <label>
              Eligible-age posts
              <select
                value={post?.id ?? ""}
                onChange={(e) => select(e.target.value)}
              >
                {own.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {current === "Max" || current === "Ultra" ? (
            !post ? (
              <Link href="/studio/" className="mb-link">
                Publish a new post to activate
              </Link>
            ) : (
              <>
                {active && !member.bundled?.some((p) => p.id === post.id) && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void save((old) => {
                        const expiry = old.features?.at(-1)?.at ?? 0;
                        if (expiry + day <= Date.now())
                          throw new Error("This featured window ended.");
                        return {
                          ...old,
                          bundled: [
                            post,
                            ...(old.bundled ?? []).filter(
                              (p) => p.id !== post.id,
                            ),
                          ].slice(0, current === "Ultra" ? 2 : 1),
                        };
                      }, "Featured posts updated. Your eligibility end is unchanged.")
                    }
                  >
                    Update posts in current window
                  </button>
                )}
                <p>
                  {activationIssue(current, post, features, now) ??
                    "New eligibility end " + formatTime(now + day)}
                </p>
                <button
                  disabled={
                    busy || !!activationIssue(current, post, features, now)
                  }
                  onClick={() =>
                    void save((old) => {
                      const history = old.features ?? [],
                        at = Date.now(),
                        issue = activationIssue(current, post, history, at);
                      if (issue) throw new Error(issue);
                      return {
                        ...old,
                        features: [...history, { at, post }],
                        bundled: [
                          post,
                          ...(old.bundled ?? []).filter(
                            (p) =>
                              p.id !== post.id && (p.published ?? 0) + day > at,
                          ),
                        ].slice(0, current === "Ultra" ? 2 : 1),
                      };
                    }, "Featured window activated.")
                  }
                >
                  {active ? "Extend for 24 hours" : "Activate 24-hour window"}
                </button>
              </>
            )
          ) : (
            <small>Available on Max and Ultra.</small>
          )}
        </section>
      )}
      <details className="mb-section">
        <summary>Check service attachment rules</summary>
        <AttachmentExample />
      </details>
      <p role="status" className="mb-status">
        {error || notice}
      </p>
    </>
  );
}
