import { getAccount } from "../account/actor";
import { activePlacements } from "../listings/storage";
import type { Beneficiary } from "./campaign-ledger";
import type { SelectablePost } from "./post-options";
export function availableBeneficiaries(post?: SelectablePost): Beneficiary[] {
  if (!post) return [];
  const creator = { id: post.owner, name: post.creator };
  return [
    creator,
    ...activePlacements({
      id: post.id,
      ownerId: post.owner,
      category: post.category,
      country: post.country,
      locality: post.area,
      refuseAlternatives: post.refuseAlternatives,
    }).map((l) => ({
      id: l.ownerId,
      name: getAccount(l.ownerId).name,
      listingId: l.id,
      listingName: l.name,
    })),
  ];
}
export function beneficiaryKey(b: Beneficiary) {
  return b.listingId ? "listing:" + b.listingId : "creator:" + b.id;
}
