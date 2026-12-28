// Moderation reasons and allowed changes (M-020). The same rules apply to posts,
// products, services, comments, profiles and reported private messages, whoever
// created them (M-023 card answer).
import { BadRequestException } from '@nestjs/common';

export const MODERATION_REASONS = [
  { code: 'community_guidelines', label: 'Violates Matlao community guidelines' },
  { code: 'inappropriate', label: 'Inappropriate or offensive content' },
  { code: 'misleading', label: 'Misleading or inaccurate information' },
  { code: 'spam', label: 'Spam or repetitive content' },
  { code: 'intellectual_property', label: 'Copyright or intellectual property concern' },
  { code: 'fraud', label: 'Suspicious or fraudulent activity' },
  { code: 'wrong_category', label: 'Incorrect category or classification' },
  { code: 'duplicate', label: 'Duplicate content' },
  { code: 'other', label: 'Other (explain in the note)' },
] as const;
export type ModerationReason = typeof MODERATION_REASONS[number]['code'];

export const MODERATION_ACTIONS = ['flag', 'unflag', 'return_to_draft', 'hide', 'restore', 'delete'] as const;
export type ModerationAction = typeof MODERATION_ACTIONS[number];
export type ModerationTarget = 'post' | 'offering' | 'comment' | 'profile' | 'message' | 'review' | 'product_review';
export const MODERATION_TARGETS: readonly ModerationTarget[] = ['post', 'offering', 'comment', 'profile', 'message', 'review', 'product_review'];

/** The public state of each kind of content. */
export const PUBLIC_STATUS: Record<ModerationTarget, string> = { post: 'published', offering: 'active', comment: 'visible', profile: 'visible', message: 'visible', review: 'visible', product_review: 'visible' };
/** Only posts and offerings have a draft to go back to. */
const HAS_DRAFT = new Set<ModerationTarget>(['post', 'offering']);

/** Status after an action, or null when the action does not apply to the current status. */
export function nextStatus(kind: ModerationTarget, action: ModerationAction, status: string): string | null {
  const live = PUBLIC_STATUS[kind];
  if (status === 'deleted' || status === 'removed') return null;
  switch (action) {
    case 'flag': case 'unflag': return status;
    case 'hide': return status === live || status === 'returned' ? 'hidden' : null;
    case 'return_to_draft': return HAS_DRAFT.has(kind) && (status === live || status === 'hidden') ? 'returned' : null;
    case 'restore': return status === 'hidden' || status === 'returned' ? live : null;
    // A profile is not removed: deleting clears its photo and bio and leaves the account.
    case 'delete': return kind === 'profile' ? live : 'removed';
  }
}

export interface ModerationInput { action: ModerationAction; reason: ModerationReason; note: string; version: number }

export function parseModeration(value: unknown): ModerationInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('A JSON object is required.');
  const body = value as Record<string, unknown>;
  if (!MODERATION_ACTIONS.includes(body.action as ModerationAction)) throw new BadRequestException('Choose a moderation action.');
  if (!MODERATION_REASONS.some(reason => reason.code === body.reason)) throw new BadRequestException('Choose a reason from the list.');
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length > 2000) throw new BadRequestException('Keep the note under 2,000 characters.');
  if (body.reason === 'other' && note.length < 3) throw new BadRequestException('Explain the reason in the note when you choose Other.');
  if (typeof body.version !== 'number' || !Number.isSafeInteger(body.version)) throw new BadRequestException('Reload before moderating.');
  return { action: body.action as ModerationAction, reason: body.reason as ModerationReason, note, version: body.version };
}

/** The same for the member: "Other (explain in the note)" is a direction to staff. */
export const memberReasonLabel = (code: string) => code === 'other' ? 'Something else' : reasonLabel(code);

export function reasonLabel(code: string) {
  return MODERATION_REASONS.find(reason => reason.code === code)?.label ?? code;
}

/** What the owner is told. Flags are internal and send nothing. */
export const OWNER_NOTICE: Partial<Record<ModerationAction, { kind: string; title: string; body: string }>> = {
  hide: { kind: 'content_hidden', title: 'Your content was hidden', body: 'Matlao hid this from public view.' },
  return_to_draft: { kind: 'content_returned', title: 'Your content was moved back to draft', body: 'Matlao moved this back to draft. It is not public until it is restored.' },
  restore: { kind: 'content_restored', title: 'Your content is public again', body: 'Matlao restored this to public view.' },
  delete: { kind: 'content_removed', title: 'Your content was removed', body: 'Matlao removed this.' },
};

/** Where each kind of moderated content keeps its state. Identifiers are fixed, never user input. */
export const TARGETS: Record<ModerationTarget, { table: string; owner: string; status: string; flag: string; version: string; post: string; touch: boolean; label: string; noun: string }> = {
  post: { table: 'posts', owner: 'account_id', status: 'status', flag: 'flagged_at', version: 'version', post: 'id', touch: true, label: 'Post', noun: 'post' },
  offering: { table: 'content_offerings', owner: 'account_id', status: 'status', flag: 'flagged_at', version: 'version', post: 'NULL::uuid', touch: true, label: 'Product or service', noun: 'product or service' },
  comment: { table: 'post_comments', owner: 'account_id', status: 'status', flag: 'flagged_at', version: 'version', post: 'post_id', touch: false, label: 'Comment', noun: 'comment' },
  profile: { table: 'accounts', owner: 'id', status: 'profile_status', flag: 'profile_flagged_at', version: 'profile_version', post: 'NULL::uuid', touch: false, label: 'Profile', noun: 'profile photo and bio' },
  review: { table: 'offering_reviews', owner: 'reviewer_account_id', status: 'status', flag: 'flagged_at', version: 'version', post: 'NULL::uuid', touch: false, label: 'Review', noun: 'review' },
  product_review: { table: 'shop_product_reviews', owner: 'reviewer_account_id', status: 'status', flag: 'flagged_at', version: 'version', post: 'NULL::uuid', touch: false, label: 'Review', noun: 'shop review' },
  message: { table: 'enquiry_messages', owner: 'account_id', status: 'status', flag: 'flagged_at', version: 'version', post: 'NULL::uuid', touch: false, label: 'Message', noun: 'message' },
};
