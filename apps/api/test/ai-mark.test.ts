import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aiMarkFor, readAiMark, withAiMark } from '../dist/ai-mark.js';
import { shareRenditionArgs, smallRenditionArgs } from '../dist/worker.js';

const IPTC = 'http://cv.iptc.org/newscodes/digitalsourcetype/';
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version']); return true; } catch { return false; } })();

test('reads the mark in each way XMP can write it, and only words for AI', () => {
  assert.equal(readAiMark(bytes(`x Iptc4xmpExt:DigitalSourceType="${IPTC}trainedAlgorithmicMedia" y`)), 'trainedAlgorithmicMedia');
  assert.equal(readAiMark(bytes(`<Iptc4xmpExt:DigitalSourceType>${IPTC}compositeWithTrainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>`)), 'compositeWithTrainedAlgorithmicMedia');
  assert.equal(readAiMark(bytes(`<Iptc4xmpExt:DigitalSourceType rdf:resource='${IPTC}algorithmicMedia'/>`)), 'algorithmicMedia');
  assert.equal(readAiMark(bytes(`DigitalSourceType="${IPTC}digitalCapture"`)), null, 'a photo from a camera is not marked');
  assert.equal(readAiMark(bytes(`DigitalSourceType="${IPTC}trainedAlgorithmicMediaSecret"`)), null, 'an unknown word is never copied');
  assert.equal(readAiMark(bytes(`dc:description="${IPTC}trainedAlgorithmicMedia"`)), null, 'the same words elsewhere do not count');
  assert.equal(readAiMark(new Uint8Array(0)), null);
});

test('reads what Content Credentials say about AI when there is no XMP', () => {
  const cbor = (word: string, next = '') => { const url = IPTC + word; return 'jumbcbor\xa2factionlc2pa.createdqdigitalSourceType' + (url.length < 24 ? '' : '\x78') + String.fromCharCode(url.length) + url + next; };
  assert.equal(readAiMark(bytes(cbor('trainedAlgorithmicMedia'))), 'trainedAlgorithmicMedia');
  assert.equal(readAiMark(bytes(cbor('compositeWithTrainedAlgorithmicMedia', 'dwhen'))), 'compositeWithTrainedAlgorithmicMedia', 'the next CBOR field follows directly');
  assert.equal(readAiMark(bytes(`{"digitalSourceType": "${IPTC}trainedAlgorithmicMedia"}`)), 'trainedAlgorithmicMedia');
  assert.equal(readAiMark(bytes(cbor('digitalCapture', 'dwhen'))), null, 'a signed camera photo is not marked');
  assert.equal(readAiMark(bytes(cbor('trainedAlgorithmicMedia') + ` DigitalSourceType="${IPTC}compositeSynthetic"`)), 'compositeSynthetic', 'XMP goes first');
});

test('photos Matlao knows were made with AI are marked even when the file says nothing', () => {
  const plain = bytes('no metadata');
  assert.equal(aiMarkFor('ai_generated', plain), 'trainedAlgorithmicMedia');
  assert.equal(aiMarkFor('ai_external', plain), 'trainedAlgorithmicMedia');
  for (const source of ['upload', 'owned', 'licensed', 'creator', null, undefined]) assert.equal(aiMarkFor(source, plain), null);
  assert.equal(aiMarkFor('ai_generated', bytes(`DigitalSourceType="${IPTC}compositeSynthetic"`)), 'compositeSynthetic', 'the file knows more exactly');
});

test('a file it cannot read is left alone', () => {
  for (const broken of ['', 'text', 'RIFF', 'RIFF\xff\xff\xff\x7fWEBPVP8 \x10\0\0\0', 'RIFF\x10\0\0\0WEBPJUNK\x04\0\0\0abcd']) {
    assert.equal(withAiMark(bytes(broken), 'trainedAlgorithmicMedia'), null, JSON.stringify(broken));
  }
});

test('marked WebP and JPEG files still open, at the same size and with the same picture', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-mark-'));
  const make = (name: string, ...args: string[]) => { const path = join(dir, name); execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', ...args, '-frames:v', '1', '-y', path]); return path; };
  const files = [
    make('photo.webp', 'testsrc2=s=641x481', '-c:v', 'libwebp', '-quality', '82'),
    make('lossless.webp', 'testsrc2=s=320x241', '-c:v', 'libwebp', '-lossless', '1'),
    make('clear.webp', 'color=c=red@0.5:s=200x100,format=yuva420p', '-c:v', 'libwebp'),
    make('clear-lossless.webp', 'color=c=red@0.5:s=99x101,format=bgra', '-c:v', 'libwebp', '-lossless', '1'),
    make('photo.jpg', 'testsrc2=s=641x481', '-pix_fmt', 'yuvj420p', '-c:v', 'mjpeg'),
  ];
  const look = (path: string) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', path, '-f', 'framemd5', '-']).toString();
  for (const path of files) {
    const before = look(path), plain = readFileSync(path);
    assert.equal(readAiMark(plain), null);
    const marked = withAiMark(plain, 'trainedAlgorithmicMedia');
    assert.ok(marked, path);
    assert.equal(readAiMark(marked), 'trainedAlgorithmicMedia', path);
    assert.ok(marked.length - plain.length < 700, 'the mark costs well under a kilobyte');
    writeFileSync(path, marked);
    assert.equal(look(path), before, path);
    if (path.endsWith('.webp')) {
      const again = withAiMark(marked, 'algorithmicMedia')!;
      assert.equal(readAiMark(again), 'algorithmicMedia', 'marking twice keeps one mark');
      assert.equal(again.toString('latin1').split('XMP ').length, 2);
    }
  }
  // The next, smaller size is made from a marked file without trouble, and starts clean again.
  const small = join(dir, 'small.webp'), share = join(dir, 'share.jpg');
  execFileSync('ffmpeg', smallRenditionArgs(files[0], small));
  execFileSync('ffmpeg', shareRenditionArgs(small, share));
  assert.equal(readAiMark(readFileSync(small)), null);
  assert.equal(readAiMark(readFileSync(share)), null);
});
