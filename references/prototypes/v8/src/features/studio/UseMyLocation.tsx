"use client";
import { useEffect, useRef, useState } from "react";
import {
  locationIssue,
  suggestPlace,
  type SuggestedPlace,
} from "./nearby-place";

type Check =
  | { state: "idle" | "checking" }
  | { state: "message"; text: string }
  | { state: "suggestion"; place: SuggestedPlace };
export default function UseMyLocation({
  onChoose,
}: {
  onChoose: (place: SuggestedPlace) => void;
}) {
  const [check, setCheck] = useState<Check>({ state: "idle" });
  const requestNumber = useRef(0);
  useEffect(
    () => () => {
      requestNumber.current++;
    },
    [],
  );

  function locate() {
    const current = ++requestNumber.current;
    const update = (result: Check) => {
      if (current === requestNumber.current) setCheck(result);
    };
    try {
      if (!window.isSecureContext || !navigator.geolocation) {
        update({
          state: "message",
          text: "Location access is unavailable here. Enter your country and neighbourhood below.",
        });
        return;
      }
      setCheck({ state: "checking" });
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const place = suggestPlace(position.coords);
          update(
            place
              ? { state: "suggestion", place }
              : {
                  state: "message",
                  text: "No confident match in the offline catalogue. Enter this post’s country and neighbourhood below.",
                },
          );
        },
        (error) =>
          update({ state: "message", text: locationIssue(error.code) }),
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 },
      );
    } catch {
      update({ state: "message", text: locationIssue(2) });
    }
  }
  function dismiss() {
    requestNumber.current++;
    setCheck({ state: "idle" });
  }
  function apply(place: SuggestedPlace) {
    onChoose(place);
    setCheck({
      state: "message",
      text: `Selected ${place.name}, ${place.parent}. You can edit it below.`,
    });
  }
  return (
    <div className="st-location-assist">
      <button
        className="st-text-btn"
        type="button"
        disabled={check.state === "checking"}
        onClick={locate}
      >
        Use my location
      </button>
      <div role="status" aria-live="polite">
        {check.state === "checking" && (
          <p>Checking for a nearby neighbourhood…</p>
        )}
        {check.state === "message" && <p>{check.text}</p>}
        {check.state === "suggestion" && (
          <p>
            Your device is near{" "}
            <strong>
              {check.place.name}, {check.place.parent}
            </strong>
            . Use this location for this post?
          </p>
        )}
      </div>
      {check.state === "suggestion" && (
        <button
          type="button"
          className="st-secondary"
          onClick={() => apply(check.place)}
        >
          Use {check.place.name}
        </button>
      )}
      {(check.state === "checking" || check.state === "suggestion") && (
        <button type="button" className="st-text-btn" onClick={dismiss}>
          Enter manually
        </button>
      )}
      {check.state !== "idle" && (
        <small>
          Offline suggestions near Adabraka, Jamestown, Aburi and Yaba.{" "}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>{" "}
          ·{" "}
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC BY 4.0
          </a>
        </small>
      )}
    </div>
  );
}
