import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectProbe } from '../dist/media-policy.js';
import { probeFile } from '../dist/worker.js';

const exec = promisify(execFile);
// A 4-second test tone recorded by Chrome's MediaRecorder (audio/webm;codecs=opus) with a fake microphone.
// Like every in-app recording, its header has no duration.
const fixture = fileURLToPath(new URL('./fixtures/mediarecorder-no-duration.webm', import.meta.url));

test('an in-app recording with no duration in its header is measured from its rendered copy, not failed', async () => {
  const probe = await probeFile(fixture);
  assert.equal(probe.format?.duration, undefined);
  // Before this fix every such recording failed here and showed "Needs attention".
  assert.throws(() => inspectProbe('audio', probe), /could not be read/);
  const info = inspectProbe('audio', probe, { deferDuration: true });
  assert.equal(info.durationSeconds, null);
  const dir = await mkdtemp(join(tmpdir(), 'matlao-recording-'));
  try {
    const output = join(dir, 'rendered.mp3');
    await exec('ffmpeg', ['-nostdin', '-v', 'error', '-i', fixture, '-vn', '-c:a', 'libmp3lame', '-b:a', '96k', '-y', output]);
    const measured = inspectProbe('audio', await probeFile(output)).durationSeconds!;
    assert.ok(measured > 3 && measured < 5, String(measured));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a duration that is present is still checked when measuring is deferred', () => {
  assert.throws(() => inspectProbe('audio', { streams: [{ codec_type: 'audio' }], format: { duration: '400' } }, { deferDuration: true }), /outside the accepted limit/);
  assert.throws(() => inspectProbe('video', { streams: [{ codec_type: 'video', width: 10, height: 10 }], format: { duration: '61' } }, { deferDuration: true }), /outside the accepted limit/);
  assert.equal(inspectProbe('audio', { streams: [{ codec_type: 'audio' }], format: { duration: '70' } }, { deferDuration: true }).durationSeconds, 70);
});
