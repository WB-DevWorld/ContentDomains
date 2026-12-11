import type { MouseEvent } from "react";

// Narrations are listened to, never downloaded or reused (M-015). Browsers can
// always capture what they play, so this only removes the offered download paths.
export const narrationPlaybackProps = {
  controlsList: "nodownload noplaybackrate",
  disableRemotePlayback: true,
  onContextMenu: (event: MouseEvent<HTMLAudioElement>) => event.preventDefault(),
} as const;
