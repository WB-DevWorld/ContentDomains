"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useActor } from "../account/useActor";
import { hiddenObjectIds } from "../activity/activity-store";
import { isBlocked } from "../account/follows";
import { getActorPlan, requireActor } from "../account/actor";
import { atLeast } from "../matlao/policy";
import {
  activeCount,
  revalidatePlacements,
  activePlacements,
  allowance,
  attachService,
  eligibility,
  listProfileListings,
  removePlacement,
  type PlacementTarget,
} from "./storage";
import { useListingChanges } from "./useListings";

export function ThirdPartyServices({
  target,
}: {
  target: PlacementTarget;
  postPath: string;
}) {
  const actor = useActor(),
    version = useListingChanges();
  const [choice, setChoice] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const visible = version ? activePlacements(target) : [];
  const hiddenOffers = version ? hiddenObjectIds("offer") : [];
  const hiddenAttachments = version ? hiddenObjectIds("attachment") : [];
  const services = version
    ? listProfileListings(actor.id).filter(
        (row) =>
          row.active &&
          row.kind === "service" &&
          !hiddenOffers.includes(row.id) &&
          !hiddenAttachments.includes(target.id + "/" + row.id),
      )
    : [];
  const own = visible.find((r) => r.ownerId === actor.id);
  const selected =
    services.find((r) => r.id === (choice || own?.id)) ?? services[0];
  const issue = selected ? eligibility(target, selected, actor.id) : "";
  const restricted =
    Boolean(
      target.refuseAlternatives && atLeast(getActorPlan(target.ownerId), "Pro"),
    ) || isBlocked(target.ownerId, actor.id);
  useEffect(() => {
    revalidatePlacements(target);
  }, [
    target.id,
    target.ownerId,
    target.category,
    target.locality,
    target.country,
    target.refuseAlternatives,
  ]);
  const limit = allowance("attachment", actor.plan);
  return (
    <section className="ml-attaches" key={target.id}>
      {actor.id !== target.ownerId && (
        <details className="ml-panel">
          <summary>Offer your service on this look</summary>
          {actor.id === "guest" ? (
            <button onClick={() => requireActor()}>Choose your account</button>
          ) : (
            <div>
              {restricted ? (
                <p>
                  This post is closed to service attachments for this account.
                </p>
              ) : !atLeast(actor.plan, "Plus") ? (
                <p>
                  Service placements on other creators’ looks start on{" "}
                  <Link href="/plans/">Plus</Link>.
                </p>
              ) : (
                <>
                  <small>
                    {version ? activeCount(actor.id) : 0} of {limit} active
                    placements · {actor.plan}
                  </small>
                  {services.length ? (
                    <label>
                      Your service
                      <select
                        value={selected?.id}
                        onChange={(e) => {
                          setChoice(e.target.value);
                          setNotice("");
                        }}
                      >
                        {services.map((s) => (
                          <option value={s.id} key={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p>
                      Create a service with a photo, hair category and operating
                      area to attach it here.
                    </p>
                  )}
                  {issue && <p>{issue}</p>}
                  {selected && (
                    <button
                      disabled={busy || !!issue || own?.id === selected.id}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await attachService(target, selected.id);
                          setNotice("Your service is attached to this look.");
                        } catch (e) {
                          setNotice(
                            e instanceof Error
                              ? e.message
                              : "Could not attach the service.",
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {own ? "Replace service" : "Attach service"}
                    </button>
                  )}
                </>
              )}
              {own && (
                <button
                  onClick={() => {
                    try {
                      removePlacement(target);
                      setNotice("Placement removed.");
                    } catch {
                      setNotice("This placement could not be removed.");
                    }
                  }}
                >
                  Remove placement
                </button>
              )}
              <Link href="/listings/">Manage your offerings</Link>
            </div>
          )}
          <small role="status">{notice}</small>
        </details>
      )}
    </section>
  );
}
