"use client";
import { useEffect, useState } from "react";
import type { DevicePost } from "./post-store";
import EnrichmentStatus from "../enrichment/EnrichmentStatus";
import RichText, { RichView } from "../studio/RichText";
import { readSource, reviseWriting, type SourceBundle } from "./writing-store";
import { wordCount } from "./writing-model";

export default function WritingPanel({
  post,
  isOwner,
}: {
  post: DevicePost;
  isOwner: boolean;
}) {
  const [open, setOpen] = useState(false),
    [data, setData] = useState<SourceBundle>(),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  useEffect(() => {
    if (!open || !isOwner) return;
    let active = true;
    readSource(post.id).then(
      (next) => {
        if (active) setData(next);
      },
      () => {
        if (active) setNotice("Your article editor could not be opened.");
      },
    );
    return () => {
      active = false;
    };
  }, [post.id, open, isOwner]);
  async function save(publish: boolean) {
    if (!data || busy || (publish && !reviewed)) return;
    setBusy(true);
    setNotice("");
    try {
      await reviseWriting(post, data.writing.revision, data, publish);
      setData(await readSource(post.id));
      setReviewed(false);
      setNotice(
        publish
          ? "Article published on this post."
          : "Saved to your private workspace.",
      );
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "Could not save these changes.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-article">
      {post.publishedArticle && (
        <details>
          <summary>
            {post.articleOrigin === "transcript"
              ? "Read the transcript edition"
              : "Read the creator’s article"}
          </summary>
          <small>
            {post.articleOrigin === "transcript"
              ? "Assembled on this device from the creator-approved public transcript."
              : "Written and reviewed by the creator"}
          </small>
          <RichView value={post.publishedArticle} />
        </details>
      )}
      {isOwner && <EnrichmentStatus post={post} />}
      {isOwner && (
        <details onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>Article and private sources</summary>
          {open && data && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save(false);
              }}
            >
              <strong>{data.writing.state}</strong>
              {!data.transcript && (
                <p>
                  The media post is available. Add the separate recording’s
                  transcript to prepare its explanation.
                </p>
              )}
              <label>
                Corrected narration transcript
                <textarea
                  value={data.transcript}
                  rows={4}
                  maxLength={16000}
                  onChange={(e) =>
                    setData({ ...data, transcript: e.target.value })
                  }
                />
              </label>
              <small>
                {post.privateNarration
                  ? "Your recording and verbatim transcript stay private."
                  : "Saving this transcript enables playback for anyone who can open the post."}
              </small>
              <details>
                <summary>Private source notes</summary>
                <RichText
                  label="Notes for the article"
                  value={data.notes}
                  maxLength={12000}
                  onChange={(notes) => setData({ ...data, notes })}
                />
              </details>
              <RichText
                label="Article draft"
                value={data.writing.draft}
                onChange={(draft) => {
                  setReviewed(false);
                  setData({ ...data, writing: { ...data.writing, draft } });
                }}
              />
              <small>
                {wordCount(data.writing.draft)} / 300 words minimum. Use only
                details you can support.
              </small>
              <label>
                <input
                  type="checkbox"
                  checked={reviewed}
                  onChange={(e) => setReviewed(e.target.checked)}
                />{" "}
                I checked the facts, consent and any details taken from private
                sources.
              </label>
              <div className="mt-file-buttons">
                <button disabled={busy} type="submit">
                  Save draft and sources
                </button>
                <button
                  type="button"
                  disabled={
                    busy || !reviewed || wordCount(data.writing.draft) < 300
                  }
                  onClick={() => void save(true)}
                >
                  Publish reviewed article
                </button>
              </div>
              {data.writing.history.length > 0 && (
                <details>
                  <summary>
                    Published revisions ({data.writing.history.length})
                  </summary>
                  {data.writing.history
                    .slice()
                    .reverse()
                    .map((revision, i) => (
                      <details key={i}>
                        <summary>
                          {new Date(revision.at).toLocaleString()} ·{" "}
                          {revision.origin === "transcript"
                            ? "local transcript edition"
                            : "creator"}
                        </summary>
                        <RichView value={revision.text} />
                      </details>
                    ))}
                </details>
              )}
            </form>
          )}
          <p role="status">{notice}</p>
        </details>
      )}
    </section>
  );
}
