"use client";
import { useState } from "react";
import {
  atLeast,
  attachmentIssue,
  narrationMinimum,
  plans,
  type Plan,
} from "../matlao/policy";

export default function PlanPreview() {
  const [plan, setPlan] = useState<Plan>("Free");
  const [coverage, setCoverage] = useState("other");
  const [permitted, allow] = useState(true);
  const [relevant, markRelevant] = useState(true);
  const issue = attachmentIssue({
    plan,
    ownsService: true,
    relevant,
    permitted,
    placeResolved: coverage !== "unknown",
    coversPostArea: coverage === "same",
  });
  return (
    <>
      <section className="mn-surface-card">
        <h2>What can I do?</h2>
        <label>
          Preview membership{" "}
          <select
            value={plan}
            onChange={(event) => setPlan(event.target.value as Plan)}
          >
            {plans.map((plan) => (
              <option key={plan}>{plan}</option>
            ))}
          </select>
        </label>
        <ul>
          <li>
            At least {narrationMinimum(plan)} seconds of spoken explanation.
          </li>
          <li>
            {atLeast(plan, "Pro")
              ? "Private narration available."
              : "Narration plays publicly on live posts."}
          </li>
          <li>
            Attach one owned{" "}
            {atLeast(plan, "Basic") ? "product or service" : "product"} to your
            own published post.
          </li>
          {!atLeast(plan, "Pro") && (
            <li>Up to 10 new post-video uses per month.</li>
          )}
          <li>
            {atLeast(plan, "Pro")
              ? "You can prevent otherwise eligible attachments to your own post."
              : "You can block and report abuse. Pro and above can turn off otherwise eligible attachments."}
          </li>
          {plan === "Free" && (
            <li>
              Follow 20 eligible accounts to receive new follows. Existing
              followers stay.
            </li>
          )}
        </ul>
      </section>
      <section className="mn-surface-card">
        <h2>Attach a service to another post</h2>
        <p>
          Example: a creator posts a braid look from Osu. You offer your own
          braiding service.
        </p>
        <label>
          Service coverage{" "}
          <select
            value={coverage}
            onChange={(event) => setCoverage(event.target.value)}
          >
            <option value="other">Spintex only · Different area</option>
            <option value="same">
              Spintex and Osu · Includes the post’s area
            </option>
            <option value="unknown">Locality still being verified</option>
          </select>
        </label>
        <label className="mn-check">
          <input
            type="checkbox"
            checked={permitted}
            onChange={(event) => allow(event.target.checked)}
          />{" "}
          This provider can attach to the post
        </label>
        <label className="mn-check">
          <input
            type="checkbox"
            checked={relevant}
            onChange={(event) => markRelevant(event.target.checked)}
          />{" "}
          The service is relevant to the post
        </label>
        <p className="mn-pill" role="status">
          {issue ??
            "Eligible in this example. Live publishing also checks quota and offer status."}
        </p>
      </section>
    </>
  );
}
