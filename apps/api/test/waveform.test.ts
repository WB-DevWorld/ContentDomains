import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audibleSeconds, waveformArgs, waveformPeaks, WAVEFORM_BARS } from '../dist/worker.js';

function pcm(values: number[]) {
  const bytes = new Uint8Array(values.length * 2);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setInt16(index * 2, Math.round(value * 32767), true));
  return bytes;
}

test('waveform bars follow loudness, scale to the loudest slice and stay within 0 to 100', () => {
  const quiet = Array.from({ length: 400 }, (_, i) => Math.sin(i) * 0.1);
  const loud = Array.from({ length: 400 }, (_, i) => Math.sin(i) * 0.9);
  const bars = waveformPeaks(pcm([...quiet, ...loud]), 8);
  assert.equal(bars.length, 8);
  assert.ok(bars.slice(0, 4).every(bar => bar < 20), 'quiet half stays low');
  assert.ok(bars.slice(4).every(bar => bar > 80), 'loud half is tall');
  assert.ok(bars.every(bar => Number.isInteger(bar) && bar >= 0 && bar <= 100));
  assert.deepEqual(waveformPeaks(pcm(new Array(100).fill(0)), 8), new Array(8).fill(0), 'silence draws flat');
  assert.deepEqual(waveformPeaks(pcm([0.5]), 8), [], 'too short to draw');
  assert.equal(WAVEFORM_BARS, 56);
});

test('the worker decodes real audio to PCM for its waveform', { skip: (() => { try { execFileSync('ffmpeg', ['-version']); return false; } catch { return 'ffmpeg is not installed'; } })() }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'matlao-wave-test-'));
  try {
    const input = join(dir, 'tone.mp3');
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-af', 'volume=enable=lt(t\\,1):volume=0.05', '-c:a', 'libmp3lame', '-y', input]);
    const output = join(dir, 'out.pcm');
    execFileSync('ffmpeg', waveformArgs(input, output));
    const bars = waveformPeaks(await readFile(output));
    assert.equal(bars.length, WAVEFORM_BARS);
    const firstHalf = bars.slice(4, 24), secondHalf = bars.slice(32, 52);
    assert.ok(Math.max(...firstHalf) < Math.min(...secondHalf), 'the quieter first second draws lower');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a recording without any sound is told from a quiet voice (M-221)', () => {
  const tone = (level: number, seconds: number) => Array.from({ length: 4000 * seconds }, (_, i) => Math.sin(i) * level);
  assert.equal(audibleSeconds(pcm(new Array(8000).fill(0))), 0);
  assert.equal(audibleSeconds(pcm(tone(0.0005, 60))), 0, 'the hiss of an unplugged microphone is not sound');
  assert.equal(audibleSeconds(pcm(tone(0.01, 2))), 2, 'a whisper is');
  assert.equal(audibleSeconds(pcm([...tone(0.2, 1), ...new Array(4000 * 9).fill(0)])), 1, 'pauses are not counted');
  assert.equal(audibleSeconds(pcm([])), 0);
});
