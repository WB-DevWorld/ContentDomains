"use client";
import { useEffect, useState } from "react";
import { actorChangeEvent } from "../account/actor";
import { followChangeEvent } from "../account/follows";
import { listingChange, revalidatePlacements } from "./storage";

export function useListingChanges() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const update = () => {
      revalidatePlacements();
      setVersion((n) => n + 1);
    };
    update();
    const events = [
      listingChange,
      actorChangeEvent,
      followChangeEvent,
      "matlao:place-review",
      "storage",
      "pageshow",
    ];
    events.forEach((k) => window.addEventListener(k, update));
    return () => events.forEach((k) => window.removeEventListener(k, update));
  }, []);
  return version;
}
