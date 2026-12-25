"use client";
import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { useSession } from "./session";

const Panel = dynamic(() => import("./Moderation").then(module => module.ModerationPanel), { ssr: false });

/** The staff tools beside a comment, a review or an offering. Their code loads only for staff (M-180); the API checks again. */
export function ModerationPanel(props: ComponentProps<typeof Panel>) {
  const { session } = useSession();
  return session?.capabilities.editorialReview === true ? <Panel {...props} /> : null;
}
