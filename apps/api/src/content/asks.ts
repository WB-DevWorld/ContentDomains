import { ContentValidationError } from './content.policy.js';

// M-173: "Ask for this look". A signed-in person can write to whoever posted a look, or to a profile,
// without a listing in between. Messages stay on Matlao.

export type AskSettings = { open: boolean };

export function parseAskSettings(value: Record<string, unknown>): AskSettings {
  if (typeof value.open !== 'boolean') throw new ContentValidationError('Choose whether people can ask you about your looks.');
  return { open: value.open };
}

/** The name an ask about a look carries in Activity: its title or the first line of its caption. */
export function lookName(title: string | null | undefined, caption: string): string {
  const first = (title?.trim() || caption.trim().split(/\n/u)[0]!.trim()).replace(/\s+/g, ' ');
  const letters = Array.from(first);
  return letters.length > 100 ? letters.slice(0, 99).join('').trimEnd() + '…' : first || 'A look';
}
