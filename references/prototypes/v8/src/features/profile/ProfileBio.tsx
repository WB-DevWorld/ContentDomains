"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import { actorChangeEvent, getActorPlan } from "../account/actor";
import { followChangeEvent } from "../account/follows";
import { useActor } from "../account/useActor";
import { atLeast, type Plan } from "../matlao/policy";
import {
  bioChangeEvent,
  bioLimit,
  bioParts,
  publicBio,
  readBio,
  saveBio,
} from "./bio";
import "./profile-bio.css";

function subscribe(change: () => void) {
  const events = [
    "storage",
    actorChangeEvent,
    followChangeEvent,
    bioChangeEvent,
    "focus",
  ];
  events.forEach((event) => window.addEventListener(event, change));
  return () =>
    events.forEach((event) => window.removeEventListener(event, change));
}

function BioEditor({
  owner,
  text,
  plan,
  done,
}: {
  owner: string;
  text: string;
  plan: Plan;
  done: (saved: boolean) => void;
}) {
  const label = useId();
  const [draft, setDraft] = useState(text);
  const [issue, setIssue] = useState("");
  const limit = bioLimit(plan);
  const count = Array.from(draft).length;
  return (
    <form
      className="mb-bio-form"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          saveBio(owner, limit ? draft : "");
          done(true);
        } catch (error) {
          setIssue(
            error instanceof Error ? error.message : "Please try again.",
          );
        }
      }}
    >
      {limit ? (
        <>
          <label htmlFor={label}>About you</label>
          <textarea
            id={label}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setIssue("");
            }}
            rows={4}
            aria-describedby={label + "-limit"}
            placeholder="What would you like people to know about your work or interests?"
          />
          <small id={label + "-limit"}>
            {count.toLocaleString()} / {limit.toLocaleString()} characters.{" "}
            {atLeast(plan, "Max")
              ? "Website addresses starting with https:// or http:// become links."
              : "Website addresses appear as plain text."}
          </small>
        </>
      ) : (
        <p>
          Profile bios are available with{" "}
          <Link href="/plans/">Plus and above</Link>.{" "}
          {text && "Your saved bio is hidden on this plan."}
        </p>
      )}
      {issue && <p role="alert">{issue}</p>}
      <div className="mb-bio-actions">
        {(limit > 0 || text) && (
          <button type="submit" disabled={limit > 0 && count > limit}>
            {limit ? "Save bio" : "Remove saved bio"}
          </button>
        )}
        <button type="button" onClick={() => done(false)}>
          {limit || text ? "Cancel" : "Close"}
        </button>
      </div>
    </form>
  );
}

export function ProfileBio({
  ownerId,
  fallback = "",
}: {
  ownerId: string;
  fallback?: string;
}) {
  const actor = useActor();
  const plan = useSyncExternalStore(
    subscribe,
    () => getActorPlan(ownerId),
    () => "Free" as Plan,
  );
  const stored = useSyncExternalStore(
    subscribe,
    () => readBio(ownerId),
    () => "",
  );
  const own = ownerId !== "guest" && actor.id === ownerId;
  const [editing, setEditing] = useState("");
  const [saved, setSaved] = useState("");
  const [expanded, expand] = useState("");
  const context = ownerId + "|" + plan;
  const visible = publicBio(stored, plan);
  const length = Array.from(visible).length;
  const shortened = length > 320 && expanded !== context;
  const excerpt = shortened
    ? Array.from(visible).slice(0, 280).join("").trimEnd() + "…"
    : visible;
  if (!own && !visible && !fallback) return null;
  return (
    <section className="mb-profile-bio" aria-label="Profile bio">
      {!visible && fallback && <p className="mb-bio-copy">{fallback}</p>}
      {visible && (
        <p className="mb-bio-copy">
          {(shortened
            ? [{ text: excerpt, href: undefined }]
            : bioParts(visible, plan)
          ).map((piece, index) =>
            piece.href ? (
              <a
                key={index}
                href={piece.href}
                target="_blank"
                rel="noopener noreferrer ugc"
              >
                {piece.text}
              </a>
            ) : (
              <span key={index}>{piece.text}</span>
            ),
          )}
        </p>
      )}
      {length > 320 && (
        <button
          type="button"
          className="mb-bio-edit"
          aria-expanded={!shortened}
          onClick={() => expand(shortened ? context : "")}
        >
          {shortened ? "Read full bio" : "Show less"}
        </button>
      )}
      {own &&
        (editing === context ? (
          <BioEditor
            key={context}
            owner={ownerId}
            text={stored}
            plan={plan}
            done={(success) => {
              setEditing("");
              setSaved(success ? context : "");
            }}
          />
        ) : (
          <button
            type="button"
            className="mb-bio-edit"
            onClick={() => {
              setEditing(context);
              setSaved("");
            }}
          >
            {stored ? "Edit bio" : "Add a bio"}
          </button>
        ))}
      {own && saved === context && (
        <small role="status">Bio updated on this device.</small>
      )}
    </section>
  );
}
