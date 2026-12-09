"use client";
import { useActor } from "../account/useActor";
import { membershipMenuLabel } from "./model";
import Link from "next/link";
import type { ReactNode } from "react";
import "./benefits.css";
export function CommercialPage({
  title,
  intro,
  page,
  children,
}: {
  title: string;
  intro: string;
  page: string;
  children: ReactNode;
}) {
  const actor = useActor();
  const membership = membershipMenuLabel(actor.id, actor.plan);
  return (
    <div className="mn-surface mb-surface">
      <header>
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      <nav aria-label="Creator tools" className="mb-links">
        {[
          ...(membership ? [["/plans/", membership]] : []),
          ["/promote/", "Promotions"],
          ["/account/", "Account"],
        ].map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={href === page ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
export const formatTime = (timestamp: number) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Accra",
  }).format(timestamp) + " GMT";
