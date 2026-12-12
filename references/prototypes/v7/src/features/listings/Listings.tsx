"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ProfileBio } from "../profile/ProfileBio";
import { getAccount, requireActor } from "../account/actor";
import { useActor } from "../account/useActor";
import { isBlocked } from "../account/follows";
import { atLeast } from "../matlao/policy";
import { addLibraryItem } from "../studio/library-store";
import LibraryPicker from "../studio/LibraryPicker";
import {
  allowance,
  ownPlacements,
  placementUrl,
  readProfileListing,
  removePlacement,
  knownAreas,
  listProfileListings,
  profileCategories,
  saveListing,
  type ProfileListing,
} from "./storage";
import { validateListingVideo } from "./video";
import { MemberOffer } from "./MemberOffer";
import { useListingChanges } from "./useListings";
import "./listings.css";

import { photoThumbnail } from "./thumbnail";

function ListingForm({
  ownerId,
  existing,
  done,
}: {
  ownerId: string;
  existing?: ProfileListing;
  done: () => void;
}) {
  const actor = useActor();
  const [kind, setKind] = useState(existing?.kind ?? "product"),
    [name, setName] = useState(existing?.name ?? ""),
    [description, setDescription] = useState(existing?.description ?? "");
  const [country, setCountry] = useState(existing?.country ?? "GH"),
    [areas, setAreas] = useState(existing?.areas.join(", ") ?? "");
  const [category, setCategory] = useState<string>(
      existing?.category ?? profileCategories[0],
    ),
    [example, setExample] = useState(existing?.example ?? "own");
  const [parent, setParent] = useState(existing?.parent ?? ""),
    [videoId, setVideoId] = useState(existing?.videoId ?? "");
  const videoInput = useRef<HTMLInputElement>(null);
  async function chooseVideo(blob: Blob, knownId?: string, name?: string) {
    setReading(true);
    setError("");
    try {
      await validateListingVideo(blob);
      const id =
        knownId ??
        (await addLibraryItem(blob, name ?? "Listing video", "video")).id;
      setVideoId(id);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Choose a playable short video.",
      );
    } finally {
      setReading(false);
    }
  }
  const [image, setImage] = useState(existing?.image ?? ""),
    [imageId, setImageId] = useState(existing?.imageId ?? ""),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function choose(blob: Blob, filename?: string, knownId?: string) {
    setReading(true);
    setError("");
    try {
      const url = await photoThumbnail(blob);
      const id =
        knownId ??
        (await addLibraryItem(blob, filename ?? "Listing photo", "image")).id;
      setImageId(id);
      setImage(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Choose a readable photo.");
    } finally {
      setReading(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await saveListing({
        id: existing?.id ?? crypto.randomUUID(),
        createdAt: existing?.createdAt ?? Date.now(),
        ownerId,
        kind,
        name: name.trim(),
        description: description.trim(),
        category,
        country,
        areas: areas
          .split(",")
          .map((a) => a.trim())
          .filter(Boolean),
        image,
        imageId: imageId || undefined,
        revision: existing?.revision ?? 0,
        example,
        videoId: videoId || undefined,
        parent: parent.trim(),
        active: existing?.active ?? true,
      });
      done();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Your changes could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }
  async function withdrawMedia() {
    if (!existing) return;
    setSaving(true);
    try {
      await saveListing({
        ...existing,
        revision: existing.revision ?? 0,
        image: "",
        imageId: undefined,
        videoId: undefined,
        active: false,
      });
      done();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not withdraw listing media.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="ml-form" onSubmit={submit}>
      {existing?.image && (
        <details>
          <summary>Withdraw listing media</summary>
          <p>
            Removing the required photo
            {existing.videoId ? " and optional video" : ""} archives this
            offering and ends its active placements. Your account library keeps
            its files.
          </p>
          <button
            type="button"
            disabled={saving || reading}
            onClick={withdrawMedia}
          >
            Archive offering and remove{" "}
            {existing.videoId ? "photo and video" : "photo"}
          </button>
        </details>
      )}
      <h2>{existing ? "Edit offering" : "New offering"}</h2>
      <label>
        Offering type
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as ProfileListing["kind"])}
        >
          <option value="product">Product</option>
          <option disabled={!atLeast(actor.plan, "Basic")} value="service">
            Service{!atLeast(actor.plan, "Basic") ? " · Basic and above" : ""}
          </option>
        </select>
      </label>
      <label>
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={90}
          placeholder={
            kind === "service"
              ? "e.g. Knotless braid refresh"
              : "e.g. Handmade satin wrap"
          }
        />
      </label>
      <label>
        What should someone know?
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
          rows={3}
          maxLength={500}
        />
      </label>
      <div className="ml-grid">
        <label>
          Hair category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {profileCategories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Country
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setAreas("");
            }}
          >
            <option value="GH">Ghana</option>
            <option value="NG">Nigeria</option>
            <option value="US">United States</option>
          </select>
        </label>
      </div>
      <label>
        {kind === "service"
          ? "Operating neighbourhoods"
          : "Availability locality"}
        <input
          required
          value={areas}
          onChange={(e) => setAreas(e.target.value)}
          list="ml-areas"
          maxLength={150}
          placeholder={knownAreas(country).slice(0, 2).join(", ")}
        />
      </label>
      <datalist id="ml-areas">
        {knownAreas(country).map((a) => (
          <option key={a}>{a}</option>
        ))}
      </datalist>
      {kind === "service" && (
        <small>
          Separate each area with a comma. Plus and Pro placements use confirmed
          neighbourhoods.
        </small>
      )}
      {areas
        .split(",")
        .some(
          (s) =>
            s.trim() &&
            !knownAreas(country).some(
              (a) => a.toLowerCase() === s.trim().toLowerCase(),
            ),
        ) && (
        <label>
          City or district for the new neighbourhood
          <input
            value={parent}
            onChange={(e) => setParent(e.target.value)}
            placeholder="Nearby city or district"
            maxLength={100}
          />
          <small>
            Unconfirmed areas can appear on your profile. Geographic placements
            on Plus and Pro require confirmed areas.
          </small>
        </label>
      )}
      <label>Listing photo</label>
      {existing && !existing.imageId && existing.image && (
        <small>
          The original file for this older listing photo was not recorded.
          Choose a library photo to link it.
        </small>
      )}
      {image && (
        <img
          className="ml-thumb"
          src={image}
          width={100}
          height={100}
          alt="Selected listing photo"
        />
      )}
      <div className="ml-actions">
        <button
          type="button"
          disabled={reading}
          onClick={() => input.current?.click()}
        >
          Upload photo
        </button>
        <input
          ref={input}
          hidden
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void choose(f, f.name);
          }}
        />
        <LibraryPicker
          onSelect={(item, blob) => void choose(blob, item.name, item.id)}
        />
      </div>
      {(atLeast(actor.plan, "Pro") || videoId) && (
        <details className="ml-clip">
          <summary>Listing video · optional</summary>
          <small>One public clip, up to 60 seconds.</small>
          {videoId && (
            <div>
              <small>Video selected</small>{" "}
              <button type="button" onClick={() => setVideoId("")}>
                Remove video
              </button>
            </div>
          )}
          {atLeast(actor.plan, "Pro") && (
            <div className="ml-actions">
              <button
                type="button"
                disabled={reading}
                onClick={() => videoInput.current?.click()}
              >
                Upload video
              </button>
              <input
                hidden
                ref={videoInput}
                type="file"
                accept="video/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void chooseVideo(f, undefined, f.name);
                }}
              />
              <LibraryPicker
                onSelect={(item, blob) => void chooseVideo(blob, item.id)}
              />
            </div>
          )}
        </details>
      )}
      <label>
        Image credit
        <select
          value={example}
          onChange={(e) =>
            setExample(e.target.value as ProfileListing["example"])
          }
        >
          <option value="own">My own work or product</option>
          <option value="concept">
            Concept reference used with permission
          </option>
        </select>
      </label>
      <p role={error ? "alert" : "status"}>
        {error || (reading ? "Preparing photo…" : "")}
      </p>
      <div className="ml-actions">
        <button
          className="ml-primary"
          type="submit"
          disabled={saving || reading}
        >
          {existing ? "Save offering" : "Publish to profile"}
        </button>
        <button type="button" onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Listings() {
  const actor = useActor(),
    version = useListingChanges();
  const [profile, setProfile] = useState<string | null>(null),
    [editor, setEditor] = useState<ProfileListing | "new" | null>(null),
    [notice, setNotice] = useState("");
  useEffect(() => {
    setProfile(new URLSearchParams(location.search).get("profile"));
  }, []);
  useEffect(() => {
    setEditor(null);
    setNotice("");
  }, [actor.id]);
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get("edit");
    const item = requested ? readProfileListing(requested) : null;
    if (item && item.ownerId === actor.id) setEditor(item);
  }, [actor.id]);
  const owner = profile ?? actor.id,
    mine = owner === actor.id;
  const records =
    version && !isBlocked(actor.id, owner)
      ? listProfileListings(owner).filter((r) => mine || r.active)
      : [];
  return (
    <main className="ml-page">
      <header>
        <small>{mine ? "Your profile" : getAccount(owner).name}</small>
        <h1>{mine ? "Your offerings" : "Products & services"}</h1>
        <p>
          {mine
            ? "Publish products and services here. Attach one to your look from Monetize."
            : "Ask the creator about an offering."}
        </p>
      </header>
      {profile && <ProfileBio ownerId={owner} />}
      {mine && (
        <div className="ml-toolbar">
          <button
            className="ml-primary"
            onClick={() => {
              if (requireActor()) setEditor("new");
            }}
          >
            Add offering
          </button>
          {actor.id !== "guest" && (
            <small>
              {records.filter((r) => r.active && r.kind === "product").length}/
              {allowance("product", actor.plan)} products ·{" "}
              {records.filter((r) => r.active && r.kind === "service").length}/
              {allowance("service", actor.plan)} services
            </small>
          )}
        </div>
      )}
      {mine && editor && (
        <ListingForm
          key={typeof editor === "string" ? "new" : editor.id}
          ownerId={owner}
          existing={editor === "new" ? undefined : editor}
          done={() => setEditor(null)}
        />
      )}
      {records.length === 0 && !editor && (
        <p className="ml-empty">No offerings on this profile yet.</p>
      )}
      {records.map((r) => (
        <div className="ml-row" key={r.id}>
          {r.active ? (
            <MemberOffer listingId={r.id} />
          ) : (
            <div>
              <small>Archived</small>
              <h3>{r.name}</h3>
            </div>
          )}
          {mine && (
            <div className="ml-actions">
              <button onClick={() => setEditor(r)}>Edit</button>
              <button
                onClick={async () => {
                  try {
                    await saveListing({
                      ...r,
                      revision: r.revision ?? 0,
                      active: !r.active,
                    });
                    setNotice(
                      r.active ? "Offering archived." : "Offering restored.",
                    );
                  } catch (e) {
                    setNotice(
                      e instanceof Error
                        ? e.message
                        : "Could not update this offering.",
                    );
                  }
                }}
              >
                {r.active ? "Archive" : "Restore"}
              </button>
            </div>
          )}
        </div>
      ))}
      {mine && version > 0 && ownPlacements().length > 0 && (
        <details className="ml-panel">
          <summary>Manage service placements</summary>
          {ownPlacements().map((p) => (
            <div
              className="ml-placement"
              key={p.target.ownerId + "/" + p.target.id}
            >
              <div>
                <Link href={placementUrl(p.target)}>
                  {readProfileListing(p.listingId)?.name ?? "Service"} ·{" "}
                  {p.target.category}
                </Link>
                <small>
                  {getAccount(p.target.ownerId).name} · {p.target.locality} ·{" "}
                  {p.retired ? p.retired.reason : "Active"}
                </small>
              </div>
              {!p.retired && (
                <button
                  onClick={() => {
                    try {
                      removePlacement(p.target);
                      setNotice("Placement removed.");
                    } catch {
                      setNotice("Could not update placement.");
                    }
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </details>
      )}
      <p role="status">{notice}</p>
      <Link href={mine ? "/me/" : "/"}>
        {mine ? "Back to profile" : "Back to feed"}
      </Link>
    </main>
  );
}
