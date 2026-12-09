"use client";
import { useState } from "react";
import { getStaffRole } from "../membership/staff-role";
import { getActorId } from "../account/actor";
import { useLocalPosts } from "../local-posts/DevicePosts";
import { notifyActor } from "../activity/activity-store";
import { placeDecision, recordPlaceDecision, type Place } from "./places";

export function PlaceReview() {
  const { posts, ready } = useLocalPosts("feed");
  const [reason, setReason] = useState(""),
    [notice, setNotice] = useState("");
  const rows = new Map<
    string,
    { place: Place; country: string; authors: Set<string> }
  >();
  for (const post of posts) {
    if (post.place?.status !== "provisional") continue;
    const group = rows.get(post.place.id) ?? {
      place: post.place,
      country: post.country,
      authors: new Set<string>(),
    };
    group.authors.add(post.ownerId ?? "personal");
    rows.set(post.place.id, group);
  }
  function decide(
    row: { place: Place; country: string; authors: Set<string> },
    approved: boolean,
  ) {
    if (getStaffRole() !== "Geography editor") {
      setNotice("Choose the Geography editor role to review places.");
      return;
    }
    if (!reason.trim()) {
      setNotice("Enter the evidence or reason for this decision.");
      return;
    }
    try {
      recordPlaceDecision({
        place: row.place,
        country: row.country,
        approved,
        reason: reason.trim(),
        by: getActorId(),
        at: Date.now(),
      });
      row.authors.forEach((id) =>
        notifyActor(
          id,
          "place:" + row.place.id,
          "Your place " +
            row.place.name +
            (approved ? " was approved." : " needs correction.") +
            " " +
            reason.trim(),
          "/me/",
        ),
      );
      setReason("");
      setNotice("Place decision saved.");
    } catch {
      setNotice("Could not save the place decision.");
    }
  }
  return (
    <section>
      <h2>Locality review</h2>
      {!ready ? (
        <p>Opening submissions…</p>
      ) : rows.size === 0 ? (
        <p>No provisional localities have been submitted on visible posts.</p>
      ) : (
        <>
          <label>
            Decision evidence or reason
            <textarea
              maxLength={800}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {Array.from(rows.values()).map((row) => {
            const decision = placeDecision(row.place.id);
            return (
              <article key={row.place.id}>
                <h3>{row.place.name}</h3>
                <p>
                  {row.place.parent} · {row.country}
                </p>
                {decision && (
                  <p>
                    {decision.approved ? "Approved" : "Declined"} ·{" "}
                    {decision.reason}
                  </p>
                )}
                <button onClick={() => decide(row, true)}>
                  Approve fine locality
                </button>
                <button onClick={() => decide(row, false)}>
                  Decline locality
                </button>
              </article>
            );
          })}
        </>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
