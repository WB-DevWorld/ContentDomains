// Organisation types (M-025, M-027). The list follows AccessLobby's account-architecture
// examples. The owner chooses one in Matlao and it shows as stated, not verified,
// until AccessLobby can verify organisation types (its open question Q-004).
export const ORGANIZATION_TYPES = ['business', 'supplier', 'farm', 'school', 'agency', 'manufacturer', 'retailer', 'logistics', 'nonprofit', 'professional', 'other'] as const;
export const ORGANIZATION_TYPE_LABELS: Record<string, string> = {
  business: 'Company or business', supplier: 'Supplier', farm: 'Farm', school: 'School', agency: 'Agency', manufacturer: 'Manufacturer',
  retailer: 'Retailer', logistics: 'Logistics company', nonprofit: 'Nonprofit', professional: 'Professional organisation', other: 'Other',
};
export function organizationTypeView(type: string | null, label: string | null) {
  if (!type) return null;
  return { type, label: type === 'other' && label ? label : ORGANIZATION_TYPE_LABELS[type] ?? type, selfDescribed: true };
}
