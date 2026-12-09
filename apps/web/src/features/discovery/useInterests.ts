"use client";
import { useEffect, useState } from "react";
import { actorStorageKey } from "@/features/account/actor";
import { useActor } from "@/features/account/useActor";

export function useInterests() {
  const actor = useActor();
  const [interests, setInterests] = useState<string[]>([]);
  useEffect(() => {
    function read() {
      try {
        const data = JSON.parse(
          localStorage.getItem(actorStorageKey("matlao:interests", actor.id)) ||
            "[]",
        );
        setInterests(
          Array.isArray(data)
            ? data.filter((v): v is string => typeof v === "string")
            : [],
        );
      } catch {
        setInterests([]);
      }
    }
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, [actor.id]);
  return interests;
}
