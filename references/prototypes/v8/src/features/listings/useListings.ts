"use client";
import { useSyncExternalStore } from "react";
import { actorChangeEvent } from "../account/actor";
import { followChangeEvent } from "../account/follows";
import { activityChange } from "../activity/activity-store";
import { listingChange, revalidatePlacements } from "./storage";

const listeners = new Set<() => void>();
const events = [
  listingChange,
  actorChangeEvent,
  followChangeEvent,
  activityChange,
  "matlao:place-review",
  "storage",
  "pageshow",
];
let revision = 0;

function update() {
  revalidatePlacements();
  revision++;
  listeners.forEach((notify) => notify());
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    events.forEach((event) => window.addEventListener(event, update));
    update();
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size)
      events.forEach((event) => window.removeEventListener(event, update));
  };
}
export function useListingChanges() {
  return useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  );
}
