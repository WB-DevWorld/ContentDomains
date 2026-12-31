/**
 * Is anybody heard while a voice note is recorded (M-221)? A few times a second the loudness of a
 * moment is measured on the device; nothing is kept or sent. A quiet voice is far above this line.
 */
export const HEARD_LEVEL = 0.00316; // -50 dB of full scale

export function loudness(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

export type Heard = { checks: number; heard: number };
/** Silent only when it was really listened to, and almost nothing was above the line. */
export const isSilent = ({ checks, heard }: Heard) => checks >= 20 && heard / checks < 0.02;

/** Null where the browser cannot measure; then nothing is said about silence. */
export function listenTo(stream: MediaStream): { check(): Heard; stop(): Heard } | null {
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 8192;
    context.createMediaStreamSource(stream).connect(analyser);
    if (context.state !== "running") void context.resume().catch(() => {});
    const moment = new Float32Array(analyser.fftSize);
    const count: Heard = { checks: 0, heard: 0 };
    return {
      check() {
        // A paused context gives zeros, which would look like silence.
        if (context.state !== "running") return { ...count };
        analyser.getFloatTimeDomainData(moment);
        count.checks += 1;
        if (loudness(moment) >= HEARD_LEVEL) count.heard += 1;
        return { ...count };
      },
      stop() { void context.close().catch(() => {}); return { ...count }; },
    };
  } catch { return null; }
}
