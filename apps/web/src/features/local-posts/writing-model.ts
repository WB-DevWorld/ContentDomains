export type Writing = {
  revision: number;
  state: "Awaiting transcript" | "Needs detail" | "Review needed" | "Published";
  draft: string;
  history: { text: string; at: number; origin: "creator" | "transcript" }[];
};
export const emptyWriting = (): Writing => ({
  revision: 0,
  state: "Awaiting transcript",
  draft: "",
  history: [],
});
export function wordCount(text: string) {
  return (text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) ?? []).length;
}
export function assessTranscript(
  transcript: string,
  privateVoice: boolean,
  quote: boolean,
): Writing {
  const base = emptyWriting(),
    source = transcript.trim();
  if (!source) return base;
  if (privateVoice || !quote) return { ...base, state: "Review needed" };
  if (wordCount(source) < 300) return { ...base, state: "Needs detail" };
  // Source-grounded, extractive preview. There is deliberately no generated factual copy.
  // A human must review publication. Sensitive or private source never prepopulates this draft.
  return { ...base, state: "Review needed", draft: source };
}
