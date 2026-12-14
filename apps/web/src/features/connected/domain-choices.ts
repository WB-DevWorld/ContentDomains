"use client";
import { feedDomains } from "./domains";
import { useResource } from "./resource";

/**
 * Domains for the Feed and Explore filters: the reference list plus any domain staff added in
 * Admin › Content domains and opened for posts (M-110).
 */
export function useFilterDomains(): { id: string; name: string }[] {
  const open = useResource<{ domains: { id: string; name: string }[] }>("/api/content-domains");
  const extra = (open.data?.domains ?? []).filter(domain => !feedDomains.some(item => item.id === domain.id));
  return [...feedDomains, ...extra];
}
