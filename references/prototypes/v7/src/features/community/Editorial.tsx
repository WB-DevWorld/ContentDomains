"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useActor } from "../account/useActor";
import { setStaffRole } from "../membership/staff-role";
import { accountUrl, getActorId } from "../account/actor";
import { narrationMinimum } from "../matlao/policy";
import { inspectVisualMedia } from "../studio/inspect-media";
import { measureNarration, timeLabel } from "../studio/narration";
import {
  allBriefs,
  briefsFor,
  editorialAccounts,
  worksPerAccount,
} from "./seed";
import { approveWork, imageDigest, type SeedWork } from "./review";
import { useWorks } from "./Community";
import "./community.css";

import { seedManifest } from "./manifest";
function downloadManifest(works: SeedWork[]) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(seedManifest(works), null, 2)], {
      type: "application/json",
    }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "matlao-editorial-preflight.json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export default function Editorial() {
  const actor = useActor();
  const { works, error } = useWorks();
  const [staff, setStaff] = useState(false);
  const [id, setId] = useState(editorialAccounts[0].id);
  const [briefId, setBriefId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const account = editorialAccounts.find((a) => a.id === id)!;
  const reviewed = new Set(works.map((w) => w.briefId));
  const open = briefsFor(account).filter((b) => !reviewed.has(b.id));
  const brief = open.find((b) => b.id === briefId) || open[0];
  const complete = editorialAccounts.filter((a) =>
    briefsFor(a).every((b) => reviewed.has(b.id)),
  ).length;
  useEffect(() => {
    setStaff(false);
  }, [actor.id]);
  useEffect(() => {
    if (!staff || actor.id === "guest") return;
    setStaffRole(actor.id, "Editorial reviewer");
    return () => setStaffRole(actor.id, null);
  }, [staff, actor.id]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !staff || actor.id === "guest" || !brief) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) || "").trim();
    const image = data.get("image");
    const audio = data.get("audio");
    if (
      !(image instanceof File) ||
      !(audio instanceof File) ||
      !image.size ||
      !audio.size
    ) {
      setMessage("Choose an image and a narration recording.");
      return;
    }
    setBusy(true);
    setMessage("Checking the image and reading the audio duration…");
    try {
      if (
        !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
          image.type,
        ) ||
        !audio.type.startsWith("audio/")
      )
        throw new Error("Choose a supported image and an audio file.");
      const [digest, seconds] = await Promise.all([
        imageDigest(image),
        measureNarration(audio),
        inspectVisualMedia(image),
      ]);
      const item = {
        briefId: brief.id,
        image,
        audio,
        digest,
        seconds,
        title: field("title"),
        alt: field("alt"),
        rights: field("rights"),
        transcript: field("transcript"),
        article: field("article"),
        reviewer: actor.name,
        reviewedAt: Date.now(),
      };
      if (getActorId() !== actor.id)
        throw new Error(
          "Your active account changed. Reopen staff preview before approving this work.",
        );
      await approveWork(brief, item, data.get("reviewed") === "on");
      setMessage(
        "Added “" +
          item.title +
          "” to " +
          account.collection +
          " on this device, with " +
          timeLabel(seconds) +
          " of narration.",
      );
      form.reset();
      setBriefId("");
    } catch (ex) {
      setMessage(
        ex instanceof Error
          ? ex.message
          : "This work could not be saved. Your current form is still here.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="community-page community-editorial">
      <Link className="community-back" href="/admin/">
        ← Staff preview
      </Link>
      <header>
        <h1>Editorial seed preview</h1>
        <p>
          Prepare original AI hairstyle concepts for 60 Matlao-managed accounts.
          Each lookbook has {worksPerAccount} briefs. Reviewed work stays on
          this device.
        </p>
      </header>
      <div className="community-totals">
        <span>
          <strong>
            {works.length} / {allBriefs.length}
          </strong>{" "}
          reviewed works
        </span>
        <span>
          <strong>
            {complete} / {editorialAccounts.length}
          </strong>{" "}
          complete lookbooks
        </span>
      </div>
      <p>
        Administrative grants cover 20 Free, 12 Basic, 10 Plus, 8 Pro, 6 Max and
        4 Ultra accounts. Production identities, delegated credentials and
        published works are pending.
      </p>
      <button
        className="community-more"
        type="button"
        onClick={() =>
          downloadManifest(staff && actor.id !== "guest" ? works : [])
        }
      >
        {staff && actor.id !== "guest"
          ? "Download editorial manifest"
          : "Download planning template"}
      </button>
      {!staff || actor.id === "guest" ? (
        <section className="community-collection">
          <h2>Staff review</h2>
          {actor.id === "guest" ? (
            <Link
              className="community-action"
              href={accountUrl("/community/editorial/")}
            >
              Choose a preview account
            </Link>
          ) : (
            <button
              className="community-action"
              type="button"
              onClick={() => setStaff(true)}
            >
              Enter staff preview as {actor.name}
            </button>
          )}
        </section>
      ) : (
        <section className="community-collection">
          <h2>Prepare a work</h2>
          <p>Editorial reviewer · {actor.name}</p>
          <fieldset disabled={busy} className="community-editor-controls">
            <label>
              Curated account
              <select
                value={id}
                onChange={(e) => {
                  setId(e.target.value);
                  setBriefId("");
                  setMessage("");
                }}
              >
                {editorialAccounts.map((a) => (
                  <option value={a.id} key={a.id}>
                    {a.name} · {a.plan}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {account.focus} · {account.area}, Ghana ·{" "}
              {worksPerAccount - open.length} of {worksPerAccount} reviewed
            </p>
            <Link
              className="community-back"
              href={"/community/?account=" + encodeURIComponent(account.id)}
            >
              Open preview collection →
            </Link>
            {brief ? (
              <label>
                Open brief
                <select
                  value={brief.id}
                  onChange={(e) => {
                    setBriefId(e.target.value);
                    setMessage("");
                  }}
                >
                  {open.map((b) => (
                    <option value={b.id} key={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>This account’s brief set is complete.</p>
            )}
          </fieldset>
          {brief && (
            <form key={brief.id} onSubmit={submit}>
              <fieldset disabled={busy}>
                <label>
                  Work title
                  <input
                    name="title"
                    defaultValue={brief.title}
                    maxLength={140}
                    required
                  />
                </label>
                <label>
                  AI-generated hairstyle image
                  <input
                    name="image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    required
                  />
                </label>
                <label>
                  Describe the hairstyle in the image
                  <input name="alt" required maxLength={500} />
                </label>
                <label>
                  Image source and reuse permission
                  <input
                    name="rights"
                    placeholder="Generation record, source and applicable rights"
                    required
                    maxLength={1000}
                  />
                </label>
                <label>
                  Staff-recorded narration · minimum{" "}
                  {narrationMinimum(account.plan)} seconds
                  <input name="audio" type="file" accept="audio/*" required />
                </label>
                <label>
                  Checked narration transcript
                  <textarea name="transcript" rows={3} required />
                </label>
                <label>
                  Grounded article
                  <textarea name="article" rows={5} required />
                </label>
                <p>
                  Use the recording and visible details. Aim for 300 words where
                  the evidence supports them. The area identifies the editorial
                  association.
                </p>
                <label className="community-check">
                  <input type="checkbox" name="reviewed" required /> I checked
                  the image rights, anatomy, style name, staff narration,
                  transcript and supporting article.
                </label>
                <button className="community-action" type="submit">
                  {busy ? "Checking…" : "Approve for device preview"}
                </button>
              </fieldset>
            </form>
          )}
        </section>
      )}
      <p role="status">{message || error}</p>
    </div>
  );
}
