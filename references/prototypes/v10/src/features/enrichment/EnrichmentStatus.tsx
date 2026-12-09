"use client";
import { useEffect, useState } from "react";
import { observePosts, type DevicePost } from "../local-posts/post-store";
import { readJob, runJob } from "./runner";
import type { EnrichmentJob } from "./model";

export default function EnrichmentStatus({ post }: { post: DevicePost }) {
  const owner = post.ownerId ?? "personal";
  const [job, setJob] = useState<EnrichmentJob>();
  const [busy, setBusy] = useState(false),
    [notice, say] = useState("");
  useEffect(() => {
    let active = true,
      version = 0;
    function refresh() {
      const request = ++version;
      readJob(owner, post.id).then(
        (item) => {
          if (active && request === version) setJob(item);
        },
        () => {
          if (active) say("Could not read this device’s writing queue.");
        },
      );
    }
    refresh();
    const stop = observePosts(refresh);
    return () => {
      active = false;
      stop();
    };
  }, [owner, post.id]);
  async function retry() {
    setBusy(true);
    try {
      const updated = await runJob(owner, post.id, true);
      if (updated) setJob(updated);
      say(
        updated ? "Local writing check finished." : "This post is unavailable.",
      );
    } catch {
      say(
        "Could not finish the local check. Retry after device storage is available.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-model" aria-label="Writing progress">
      <h3>Writing progress</h3>
      <p>
        <strong>{job?.status ?? "Ready to check"}</strong>
        {job
          ? " · " + job.message
          : " · Check the public metadata for this post."}
      </p>
      {!!job?.terms.length && (
        <details>
          <summary>Suggested search phrases ({job.terms.length})</summary>
          <p>
            Derived from this post’s title, category, collection and locality.
            Search volume has not been measured.
          </p>
          <ul>
            {job.terms.map((term) => (
              <li key={term}>{term}</li>
            ))}
          </ul>
        </details>
      )}
      {job?.status !== "Published" && (
        <button type="button" disabled={busy} onClick={() => void retry()}>
          {busy ? "Checking…" : "Run writing check"}
        </button>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}
