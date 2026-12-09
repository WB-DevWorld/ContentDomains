"use client";

import narrationData from "@/data/narrations.json";
import {
  NarrationPlayer,
  type SpokenClip,
  type VoiceOptions,
} from "./NarrationPlayer";

const narrations: Record<string, SpokenClip> = narrationData;

export default function PostVoice({
  slug,
  ...options
}: VoiceOptions & { slug: string }) {
  const narration = narrations[slug];
  if (!narration) return null;
  return (
    <NarrationPlayer
      key={slug}
      {...narration}
      {...options}
      subject={slug.replaceAll("-", " ")}
      sample
    />
  );
}
