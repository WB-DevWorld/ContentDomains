import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isPreview } from "@/features/connected/mode";

/** Prototype-only features never become production controls by accident. */
export default function PreviewOnly({ children }: { children: ReactNode }) {
  if (!isPreview) notFound();
  return children;
}
