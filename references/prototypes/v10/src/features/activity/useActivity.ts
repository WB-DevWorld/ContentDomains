"use client";
import { useEffect, useReducer } from "react";
import { activityChange, hiddenPostIds } from "./activity-store";
export function useActivity() {
  const [revision, update] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    update();
    window.addEventListener("storage", update);
    window.addEventListener(activityChange, update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener(activityChange, update);
    };
  }, []);
  return revision;
}

export function useHiddenPosts() {
  const ready = useActivity();
  return ready ? hiddenPostIds() : [];
}
