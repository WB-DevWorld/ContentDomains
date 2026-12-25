import { ContentValidationError } from './content.policy.js';

// M-173: "Ask for this look". A signed-in person can write to whoever posted a look, or to a profile,
// without a listing in between, or choose WhatsApp when that person added a number.

export type AskSettings = { open: boolean; whatsapp: string | null };

/** A WhatsApp number as digits with its country code. A number written the local way (0…) is Ghanaian. */
export function parseWhatsapp(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const problem = new ContentValidationError('Enter your WhatsApp number like 024 123 4567, or with its country code like +44 7700 900123.');
  if (typeof value !== 'string' || value.length > 40 || !/^[+\d\s().-]+$/.test(value.trim())) throw problem;
  const text = value.trim().replace(/[\s().-]/g, '');
  const digits = text.startsWith('+') ? text.slice(1) : text.startsWith('00') ? text.slice(2) : text.startsWith('0') ? '233' + text.slice(1) : text;
  if (!/^[1-9]\d{7,14}$/.test(digits) || (digits.startsWith('233') && digits.length !== 12)) throw problem;
  return digits;
}

export function parseAskSettings(value: Record<string, unknown>): AskSettings {
  if (typeof value.open !== 'boolean') throw new ContentValidationError('Choose whether people can ask you about your looks.');
  return { open: value.open, whatsapp: parseWhatsapp(value.whatsapp) };
}

/** The name an ask about a look carries in Activity: its title or the first line of its caption. */
export function lookName(title: string | null | undefined, caption: string): string {
  const first = (title?.trim() || caption.trim().split(/\n/u)[0]!.trim()).replace(/\s+/g, ' ');
  const letters = Array.from(first);
  return letters.length > 100 ? letters.slice(0, 99).join('').trimEnd() + '…' : first || 'A look';
}
