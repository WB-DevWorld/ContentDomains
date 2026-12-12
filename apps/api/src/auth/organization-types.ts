// Organisation kinds (M-028, revised with M-032's companion decision on 11 December
// 2026). These are AccessLobby's ten shared kinds from its ADR 023, which the owner
// accepted, with the same values and labels, so a later move to AccessLobby is a copy.
// A separate business category says what the organisation does (for example, salon).
// Both are self-described: Matlao shows them as such and grants nothing because of them.
// Supplier, seller, agency and similar are roles inside an app, not kinds.
export const ORGANIZATION_TYPES = ['business', 'sole_proprietor', 'nonprofit', 'educational_institution', 'association', 'cooperative',
  'community_organization', 'government_institution', 'project_organization', 'informal_group'] as const;
export const ORGANIZATION_TYPE_LABELS: Record<string, string> = {
  business: 'Business or company',
  sole_proprietor: 'Just me, such as an independent hairdresser',
  nonprofit: 'Charity, NGO or nonprofit',
  educational_institution: 'School or training centre',
  association: 'Professional or trade association',
  cooperative: 'Cooperative of producers or traders',
  community_organization: 'Local community group',
  government_institution: 'Government body or public agency',
  project_organization: 'Temporary project or initiative',
  informal_group: 'Small team without incorporation',
};
/** Short labels for badges on small screens. */
export const ORGANIZATION_TYPE_SHORT: Record<string, string> = {
  business: 'Business', sole_proprietor: 'Sole proprietor', nonprofit: 'Nonprofit', educational_institution: 'School or training centre',
  association: 'Association', cooperative: 'Cooperative', community_organization: 'Community group', government_institution: 'Government body',
  project_organization: 'Project', informal_group: 'Informal group',
};

export function cleanBusinessCategory(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length >= 2 && text.length <= 80 ? text : undefined;
}

export function organizationTypeView(type: string | null, businessCategory: string | null) {
  if (!type && !businessCategory) return null;
  return { type, label: type ? ORGANIZATION_TYPE_SHORT[type] ?? type : null, businessCategory, verification: 'self_described' as const, source: 'self_described_in_matlao' as const };
}
