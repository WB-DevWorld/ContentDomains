"use client";
import { useSyncExternalStore } from "react";
import {
  actorChangeEvent,
  getAccount,
  getActorId,
  getActorPlan,
} from "./actor";
import type { Plan } from "../matlao/policy";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(actorChangeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(actorChangeEvent, listener);
  };
}
export function useActor() {
  const encoded = useSyncExternalStore(
    subscribe,
    () => getActorId() + "|" + getActorPlan(),
    () => "guest|Free",
  );
  const [id, plan] = encoded.split("|");
  return { ...getAccount(id), plan: plan as Plan };
}
