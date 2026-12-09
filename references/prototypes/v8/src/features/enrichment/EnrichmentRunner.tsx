"use client";
import { useEffect } from "react";
import { useActor } from "../account/useActor";
import { observePosts } from "../local-posts/post-store";
import { drainEnrichment } from "./runner";

// Mount once under the app shell. All writes run after publication has committed.
export default function EnrichmentRunner() {
  const actor = useActor();
  useEffect(() => {
    if (actor.id === "guest") return;
    let active = true,
      running = false,
      needsPass = false;
    let timer: ReturnType<typeof setTimeout>;
    async function processQueue() {
      if (!active || running) return;
      running = true;
      try {
        do {
          needsPass = false;
          await drainEnrichment(actor.id);
        } while (active && needsPass);
      } catch {
        /* A later visit or the owner's retry can reopen unavailable device storage. */
      } finally {
        running = false;
      }
    }
    const wake = () => {
      needsPass = true;
      clearTimeout(timer);
      timer = setTimeout(() => void processQueue(), 10);
    };
    const unsubscribe = observePosts(wake);
    wake();
    window.addEventListener("online", wake);
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("online", wake);
    };
  }, [actor.id]);
  return null;
}
