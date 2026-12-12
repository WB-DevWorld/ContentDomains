export type Beneficiary = {
  id: string;
  name: string;
  listingId?: string;
  listingName?: string;
};
export type DeliveryBatch = {
  id: string;
  reviewer: string;
  at: number;
  impressions: number;
  clicks: number;
  enquiries: number;
  beneficiaryId?: string;
  reason: string;
};
type LedgerCampaign = {
  budget: number;
  beneficiary: boolean;
  beneficiaryAccount?: Beneficiary;
  post: { owner?: string };
  status: string;
  start?: number;
  extended?: boolean;
  delivery?: DeliveryBatch[];
};
const day = 86400000;
export function campaignBalance(c: LedgerCampaign, now: number) {
  const highest = c.beneficiary ? 6 : 4;
  let impressions = 0,
    clicks = 0,
    enquiries = 0,
    spent = 0,
    reserved = 0;
  for (const b of c.delivery ?? []) {
    const charge = b.impressions + 3 * b.clicks + 5 * b.enquiries;
    impressions += b.impressions;
    clicks += b.clicks;
    enquiries += b.enquiries;
    spent += charge;
    if (now < b.at + day) reserved += highest * b.impressions - charge;
  }
  return {
    impressions,
    clicks,
    enquiries,
    spent,
    reserved,
    available: c.budget - spent - reserved,
  };
}
export function addDelivery<T extends LedgerCampaign>(
  c: T,
  batch: DeliveryBatch,
  now: number,
): T {
  const previous = c.delivery?.find((b) => b.id === batch.id);
  if (previous) {
    if (JSON.stringify(previous) !== JSON.stringify(batch))
      throw new Error(
        "This delivery reference already has different outcomes.",
      );
    return c;
  }
  if (
    c.status !== "Approved" ||
    c.start === undefined ||
    now < c.start ||
    now >= c.start + (c.extended ? 14 : 7) * day ||
    batch.at !== now
  )
    throw new Error("This flight is outside its delivery window.");
  if (!batch.id || !batch.reviewer || batch.reason.trim().length < 3)
    throw new Error("A reviewer and delivery note are required.");
  if (
    ![batch.impressions, batch.clicks, batch.enquiries].every(
      (v) => Number.isSafeInteger(v) && v >= 0,
    ) ||
    batch.impressions === 0 ||
    batch.clicks + batch.enquiries > batch.impressions
  )
    throw new Error(
      "Enter qualifying impressions with at most one click-only or enquiry outcome per impression.",
    );
  if (
    batch.enquiries &&
    (!c.beneficiary ||
      !batch.beneficiaryId ||
      batch.beneficiaryId !== (c.beneficiaryAccount?.id ?? c.post.owner))
  )
    throw new Error("Enquiries must belong to the declared beneficiary.");
  if (
    batch.impressions * (c.beneficiary ? 6 : 4) >
    campaignBalance(c, now).available
  )
    throw new Error(
      "The remaining unreserved budget cannot fund this batch’s maximum exposure.",
    );
  return { ...c, delivery: [...(c.delivery ?? []), batch] };
}
