"use client";
import Link from "next/link";
import { ORGANIZATION_HINT, ORGANIZATIONS_PATH, suggestsOrganization, type HintPlace } from "./organization-hint";
import { useSession } from "./session";

/** One line that leads somebody with a business to organisations (M-241). Nothing waits for it and nothing is read for it. */
export function OrganizationHint({ at }: { at: HintPlace }) {
  const { session } = useSession();
  if (!suggestsOrganization(session)) return null;
  const { text, action } = ORGANIZATION_HINT[at];
  return <p className="ct-field-note">{text} <Link className="ct-text-link" href={ORGANIZATIONS_PATH}>{action}</Link></p>;
}
