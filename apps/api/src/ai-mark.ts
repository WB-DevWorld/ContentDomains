/**
 * The "made with AI" mark inside a picture file (M-162).
 *
 * Search engines, shops and social apps read IPTC's DigitalSourceType from a picture's XMP to
 * tell people that it was made with AI. The media pipeline removes all metadata on purpose:
 * place, camera and names must never reach a public copy. This puts back that one value and
 * nothing else. Only the words listed here are ever written, never text from the uploaded file.
 */
import { readFile, writeFile } from 'node:fs/promises';

const VOCABULARY = 'http://cv.iptc.org/newscodes/digitalsourcetype/';
/** IPTC's words for pictures made fully or partly with AI or by an algorithm. */
export const AI_MARKS = ['trainedAlgorithmicMedia', 'compositeWithTrainedAlgorithmicMedia', 'compositeSynthetic', 'algorithmicMedia'] as const;
export type AiMark = typeof AI_MARKS[number];

// XMP writes the property as an attribute, as an element's text or as an rdf:resource.
const PROPERTY = /DigitalSourceType(?:\s*=\s*["']|\s+rdf:resource\s*=\s*["']|\s*>\s*)https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/([A-Za-z]{1,60})(?![A-Za-z])/g;

// Content Credentials (C2PA) hold the same address in CBOR, a length byte or two after the key, or in JSON.
const CREDENTIAL = /digitalSourceType(?:[\x60-\x7b][^h]{0,2}|"\s{0,4}:\s{0,4}")https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/([A-Za-z]{1,60})/g;

/**
 * The mark a picture carries, or null: from its XMP first, else from its Content Credentials.
 * Those are signed for the original file and cannot survive a new size, so only what they say
 * about AI is kept. Their signature is not checked. XMP that a PNG holds compressed is not read.
 */
export function readAiMark(bytes: Uint8Array): AiMark | null {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');
  for (const pattern of [PROPERTY, CREDENTIAL]) for (const match of text.matchAll(pattern)) {
    // CBOR has no closing quote, so the next field's first letter may follow the word directly.
    const mark = AI_MARKS.find(known => pattern === CREDENTIAL ? match[1].startsWith(known) : known === match[1]);
    if (mark) return mark;
  }
  return null;
}

/** The mark for a stored photo: what the file says, else what Matlao itself recorded about it. */
export function aiMarkFor(source: string | null | undefined, bytes: Uint8Array): AiMark | null {
  return readAiMark(bytes) ?? (source === 'ai_generated' || source === 'ai_external' ? 'trainedAlgorithmicMedia' : null);
}

function xmpPacket(mark: AiMark) {
  return Buffer.from('<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">'
    + '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""'
    + ' xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"'
    + ` Iptc4xmpExt:DigitalSourceType="${VOCABULARY}${mark}"/></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`, 'utf8');
}

function webpChunk(name: string, data: Buffer) {
  const head = Buffer.alloc(8);
  head.write(name, 0, 'latin1');
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

/** The extended header a WebP needs before it may hold XMP, for a file that has none yet. */
function webpHeader(name: string, data: Buffer): Buffer | null {
  let width: number, height: number, alpha = false;
  if (name === 'VP8 ' && data.length >= 10 && data.readUIntBE(3, 3) === 0x9d012a) {
    width = data.readUInt16LE(6) & 0x3fff;
    height = data.readUInt16LE(8) & 0x3fff;
  } else if (name === 'VP8L' && data.length >= 5 && data[0] === 0x2f) {
    const bits = data.readUInt32LE(1);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
    alpha = ((bits >>> 28) & 1) === 1;
  } else return null;
  if (!width || !height) return null;
  const header = Buffer.alloc(10);
  header[0] = alpha ? 0x10 : 0;
  header.writeUIntLE(width - 1, 4, 3);
  header.writeUIntLE(height - 1, 7, 3);
  return header;
}

function markWebp(file: Buffer, mark: AiMark): Buffer | null {
  const end = file.readUInt32LE(4) + 8;
  if (end > file.length) return null;
  const chunks: { name: string; data: Buffer }[] = [];
  for (let at = 12; at + 8 <= end;) {
    const size = file.readUInt32LE(at + 4);
    if (at + 8 + size > end) return null;
    chunks.push({ name: file.toString('latin1', at, at + 4), data: Buffer.from(file.subarray(at + 8, at + 8 + size)) });
    at += 8 + size + size % 2;
  }
  const first = chunks[0];
  if (!first) return null;
  if (first.name !== 'VP8X') {
    const header = webpHeader(first.name, first.data);
    if (!header) return null;
    chunks.unshift({ name: 'VP8X', data: header });
  }
  if (chunks[0].data.length < 10) return null;
  chunks[0].data[0] |= 0x04; // This file holds XMP.
  const kept = chunks.filter(chunk => chunk.name !== 'XMP ');
  const body = Buffer.concat([...kept, { name: 'XMP ', data: xmpPacket(mark) }].map(chunk => webpChunk(chunk.name, chunk.data)));
  const head = Buffer.from('RIFF\0\0\0\0WEBP', 'latin1');
  head.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([head, body]);
}

function markJpeg(file: Buffer, mark: AiMark): Buffer {
  const data = Buffer.concat([Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1'), xmpPacket(mark)]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(data.length + 2, 2);
  // The JFIF block, when there is one, has to stay first.
  const at = file[2] === 0xff && file[3] === 0xe0 ? 4 + file.readUInt16BE(4) : 2;
  return Buffer.concat([file.subarray(0, at), head, data, file.subarray(at)]);
}

/** The same picture with the mark, or null when the file is not a WebP or JPEG this can read. */
export function withAiMark(bytes: Uint8Array, mark: AiMark): Buffer | null {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (file.length > 20 && file.toString('latin1', 0, 4) === 'RIFF' && file.toString('latin1', 8, 12) === 'WEBP') return markWebp(file, mark);
  if (file.length > 6 && file[0] === 0xff && file[1] === 0xd8) return markJpeg(file, mark);
  return null;
}

/** Mark a rendered file in place. A format this cannot read stays as it was, so the photo still becomes ready. */
export async function markRendition(path: string, mark: AiMark | null) {
  if (!mark) return;
  const marked = withAiMark(await readFile(path), mark);
  if (marked) await writeFile(path, marked);
}
