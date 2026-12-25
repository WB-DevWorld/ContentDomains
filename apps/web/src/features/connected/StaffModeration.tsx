"use client";
import type { ComponentProps } from "react";
import { lazyPart } from "./lazy-part";
import { useSession } from "./session";

const Panel = lazyPart(() => import("./Moderation").then(module => module.ModerationPanel), "The staff tools didn’t load.");

/** The staff tools beside a comment, a review or an offering. Their code loads only for staff (M-180); the API checks again. */
export function ModerationPanel(props: ComponentProps<typeof Panel>) {
  const { session } = useSession();
  return session?.capabilities.editorialReview === true ? <Panel {...props} /> : null;
}
