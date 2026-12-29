import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';

// A plan change happens only as the member saw it (M-190). The preview carries a stamp; the
// confirmation sends the stamp back, and the server works the change out again for the moment of
// the preview. If the answer differs in anything, nothing happens and the member sees it afresh.
// The checksum is not a secret: it is compared with what the server works out itself, so a made-up
// one can only be refused or agree to exactly what the server would do anyway.

/** `id` names this one confirmation, so pressing twice or a lost answer never pays twice. */
export type Agreed = { id: string; at: string; digest: string };

/** How long a preview may be confirmed. A part-period price falls a little with every hour. */
export const PREVIEW_MINUTES = 15;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digestOf = (content: unknown) => createHash('sha256').update(JSON.stringify(content)).digest('hex');

export function stamp(content: unknown, now: number): Agreed {
  return { id: randomUUID(), at: new Date(now).toISOString(), digest: digestOf(content) };
}

/** What a refused confirmation says. The page goes by the status 409; `error` is for the server's own tests. */
export type AgreedWords = { error: string; missing: string; old: string; different: string };
const PLAN_WORDS: AgreedWords = {
  error: 'plan_preview_changed',
  missing: 'Refresh this page, then check the change before you confirm it. Nothing was changed.',
  old: 'You looked at this change a while ago, so nothing was changed. Check it again before you confirm.',
  different: 'Something about this change is different now, so nothing was changed. Check it again before you confirm.',
};

/** Nothing was changed; the page shows the change again as it is now. */
export function changedSince(message = PLAN_WORDS.different, error = PLAN_WORDS.error) {
  return new ConflictException({ message, error });
}

/** The id of the confirmation, whatever its age: a repeated request must still find what the first one did. */
export function agreedId(value: unknown): string | null {
  const id = (value && typeof value === 'object' ? value as { agreed?: { id?: unknown } | null } : {}).agreed?.id;
  return typeof id === 'string' && UUID.test(id) ? id.toLowerCase() : null;
}

/** The stamp the member agreed to. Without one, a request that must have one is refused. */
export function readAgreed(value: unknown, required: boolean, now: number, words: AgreedWords = PLAN_WORDS): Agreed | null {
  const sent = (value && typeof value === 'object' ? value as { agreed?: unknown } : {}).agreed as Partial<Agreed> | null | undefined;
  if (sent === undefined || sent === null) {
    if (required) throw changedSince(words.missing, words.error);
    return null;
  }
  const at = typeof sent.at === 'string' ? Date.parse(sent.at) : NaN;
  if (typeof sent.id !== 'string' || !UUID.test(sent.id) || !Number.isFinite(at) || typeof sent.digest !== 'string') throw new BadRequestException('Refresh this page, then try again.');
  if (at > now || now - at > PREVIEW_MINUTES * 60_000) throw changedSince(words.old, words.error);
  return { id: sent.id.toLowerCase(), at: new Date(at).toISOString(), digest: sent.digest };
}

export function requireSame(agreed: Agreed, content: unknown, words: AgreedWords = PLAN_WORDS) {
  if (digestOf(content) !== agreed.digest) throw changedSince(words.different, words.error);
}
