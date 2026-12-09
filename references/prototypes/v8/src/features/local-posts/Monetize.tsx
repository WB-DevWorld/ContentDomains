"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useActor } from "../account/useActor";
import { atLeast } from "../matlao/policy";
import { hiddenObjectIds } from "../activity/activity-store";
import { listProfileListings } from "../listings/storage";
import { useListingChanges } from "../listings/useListings";
import { changeDevicePost, type DevicePost } from "./post-store";
export default function Monetize({ post }: { post: DevicePost }) {
  const actor = useActor(),
    version = useListingChanges();
  const [selected, setSelected] = useState(
    post.attachedOffer?.listingId ?? (post.attachedOffer ? "legacy" : ""),
  );
  const [refuse, setRefuse] = useState(post.refuseAlternatives ?? false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const hidden = version ? hiddenObjectIds("offer") : [];
  const items = version
    ? listProfileListings(actor.id).filter(
        (i) =>
          i.active &&
          !hidden.includes(i.id) &&
          (i.kind === "product" || atLeast(actor.plan, "Basic")),
      )
    : [];
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const item = items.find((i) => i.id === selected);
      if (selected && selected !== "legacy" && !item)
        throw new Error("This offering is no longer available.");
      const offer =
        selected === "legacy"
          ? (post.attachedOffer ?? null)
          : item
            ? {
                kind: item.kind,
                name: item.name,
                locality: item.areas[0],
                country: item.country,
                parent: item.parent,
                listingId: item.id,
              }
            : null;
      await changeDevicePost(post, { offer, refuseAlternatives: refuse });
      setNotice("Post settings saved.");
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "Could not save the offering.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="device-monetize">
      <summary>Monetize</summary>
      <form onSubmit={save}>
        {actor.plan === "Free" && (
          <p>
            Attach a product you own.{" "}
            <Link href="/plans/">Upgrade to Basic</Link> to attach your service.
          </p>
        )}
        <label>
          Attach one of your offerings
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">No offering</option>
            {post.attachedOffer && !post.attachedOffer.listingId && (
              <option value="legacy">{post.attachedOffer.name}</option>
            )}
            {items.map((i) => (
              <option value={i.id} key={i.id}>
                {i.name} · {i.kind}
              </option>
            ))}
          </select>
        </label>
        <Link href="/listings/">Create or manage your offerings</Link>
        {atLeast(actor.plan, "Pro") && (
          <label className="mn-check">
            <input
              type="checkbox"
              checked={refuse}
              onChange={(e) => setRefuse(e.target.checked)}
            />{" "}
            Prevent third-party services on this post
          </label>
        )}
        <button disabled={busy} type="submit">
          Save post settings
        </button>
        <p role="status">{notice}</p>
      </form>
    </details>
  );
}
