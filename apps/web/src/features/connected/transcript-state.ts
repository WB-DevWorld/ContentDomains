// What the transcript editors decide (M-233), apart from React so tests import it.

/** The same limit as the API's. */
export const TRANSCRIPT_LIMIT = 16000;

/** What the AI heard in a recording that is not on a post yet. */
export type Heard = { state: "none" | "working" | "ready" | "no_speech" | "unavailable"; transcript?: string };

/** Words somebody typed are never replaced by the AI's: these go in only when the field is still empty. */
export function wordsToFill(typed: string, heard: Heard | null | undefined, asked: boolean) {
  return asked && !typed.trim() && heard?.state === "ready" && heard.transcript ? heard.transcript : null;
}

/** The AI's words are offered again once the text is different from them. */
export const canStartAgain = (typed: string, original: string | null | undefined) => Boolean(original && typed.trim() !== original.trim());

/** What the creator reads under their transcript, or nothing. */
export function writtenByNote(words: { writtenBy: "creator" | "matlao" | null; correctedAt?: string } | undefined, day: (date: string) => string) {
  if (words?.writtenBy === "creator") return words.correctedAt ? "Checked by you on " + day(words.correctedAt) + "." : "These are your own words.";
  if (words?.writtenBy === "matlao") return "Written down for you. Names and places can be misheard.";
  return "";
}
