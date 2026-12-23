"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

/**
 * The name on receipts (M-109). Asked at checkout instead of splitting the display name into
 * first and last names. Prefilled with the last one used, or the display name.
 */
export function useBillingName() {
  const { session } = useSession();
  const stored = useResource<{ billingName: string | null; suggested: string }>(session ? "/api/me/billing-name" : null, session?.account.id ?? "guest");
  const [name, setName] = useState("");
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched && stored.data) setName(stored.data.suggested); }, [stored.data, touched]);
  const valid = Array.from(name.trim()).length >= 2 && Array.from(name.trim()).length <= 120;
  /** Saves the name when it changed. Call before starting a checkout. */
  async function save() {
    if (!session) return;
    const next = name.trim();
    if (next === (stored.data?.billingName ?? "")) return;
    await api("/api/me/billing-name", { method: "PUT", csrfToken: session.csrfToken, body: { billingName: next } });
  }
  return { name, setName: (value: string) => { setTouched(true); setName(value); }, valid, save, ready: Boolean(stored.data), /** Nothing usable to start from: the member has to type it. */ missing: Boolean(stored.error) || (Boolean(stored.data) && stored.data!.suggested.trim().length < 2) };
}

export function BillingNameField({ billing, disabled = false }: { billing: ReturnType<typeof useBillingName>; disabled?: boolean }) {
  return <label className="ct-field">Name for the receipt
    <input value={billing.name} onChange={event => billing.setName(event.target.value)} maxLength={120} autoComplete="name" disabled={disabled} required />
    <small className="ct-field-note">Your full name, or your business name. It appears on the receipt only.</small>
  </label>;
}
