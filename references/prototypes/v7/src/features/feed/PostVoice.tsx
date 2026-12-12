"use client";
import { useState } from "react";

import narrationData from "@/data/narrations.json";
const narrations: Record<string, { transcript: string; audio: string }> =
  narrationData;

export default function PostVoice({
  slug,
  includeTranscript = false,
}: {
  slug: string;
  includeTranscript?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const narration = narrations[slug];
  if (!narration) return null;
  return (
    <details
      className="sf-voice"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Listen to the explanation</summary>
      {open && (
        <>
          <p>
            <small>
              Editorial example · AI-generated imagery and synthetic narration.
            </small>
          </p>
          <audio
            controls
            preload="none"
            src={narration.audio}
            aria-label="Play the spoken hairstyle reference"
          />
        </>
      )}
      {(includeTranscript || open) && (
        <details>
          <summary>Read transcript</summary>
          <p>{narration.transcript}</p>
        </details>
      )}
    </details>
  );
}
