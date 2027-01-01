import { narrationMinimum, type Plan } from "../matlao/policy.ts";

export function hasRequiredDuration(
  seconds: number,
  plan: Plan = "Free",
): boolean {
  return Number.isFinite(seconds) && seconds >= narrationMinimum(plan);
}

// A MediaRecorder WebM can have no container duration. Seeking to its end lets
// the media pipeline read the final timestamp. Never use wall-clock duration
// to decide whether a recording satisfies the product's minimum.
export function measureNarration(blob: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const audio = document.createElement("audio");
    let seekingEnd = false;
    let finished = false;
    const finish = (seconds: number) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      audio.onloadedmetadata =
        audio.ondurationchange =
        audio.onseeked =
        audio.onerror =
          null;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      if (Number.isFinite(seconds) && seconds > 0) resolve(seconds);
      else
        reject(
          new Error(
            "This browser could not read the audio duration. Try an MP3, WAV or M4A recording.",
          ),
        );
    };
    const timeout = setTimeout(() => finish(NaN), 12000);
    const inspect = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(audio.duration);
      } else if (!seekingEnd && audio.readyState >= 1) {
        seekingEnd = true;
        try {
          audio.currentTime = 1e8;
        } catch {
          finish(NaN);
        }
      }
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = audio.ondurationchange = audio.onseeked = inspect;
    audio.onerror = () => finish(NaN);
    audio.src = url;
  });
}
export function timeLabel(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

/** Larger files are left to the server: decoding one would take a phone's memory. */
const DECODE_LIMIT = 20 * 1024 * 1024;

/**
 * The length in seconds of a voice note that is surely shorter than `minimum`, or null when it is long enough or
 * nobody can tell here (M-231). A header can be wrong, so a short one is decoded before it is refused.
 */
export async function shortVoice(file: Blob, minimum: number): Promise<number | null> {
  try {
    if (file.size > DECODE_LIMIT || await measureNarration(file) >= minimum - 0.01) return null;
    const { duration } = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
    return duration < minimum - 0.01 ? duration : null;
  } catch { return null; }
}

/** The length in words, in whole seconds. Safari decodes a file of three seconds to 2.9999. */
export const secondsLong = (seconds: number) => seconds < 1.99 ? "about 1 second" : Math.floor(seconds + 0.01) + " seconds";
