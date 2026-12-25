// The one address the browser sees, as Cloudflare is on a real server. /journey-media/ is a
// stand-in for the private file store (the S3 calls Matlao makes, kept in memory); everything
// else goes to the web app. One address keeps the real security policy in force: uploads go to
// "self", so no exception is needed for the tests.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request as forward } from 'node:http';

export const BUCKET = 'journey-media';

export async function startFront({ port, webPort }) {
  // One picture is in the store from the start, for looks that were published before a journey.
  const files = new Map([[`/${BUCKET}/look.jpg`, { bytes: readFileSync(new URL('../files/look.jpg', import.meta.url)), type: 'image/jpeg', etag: '"look"' }]]);
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (!pathname.startsWith(`/${BUCKET}/`)) {
      const upstream = forward({ host: '127.0.0.1', port: webPort, path: request.url, method: request.method, headers: request.headers }, answer => {
        response.writeHead(answer.statusCode, answer.headers); answer.pipe(response);
      });
      upstream.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end(); });
      request.on('error', () => upstream.destroy());
      return request.pipe(upstream);
    }
    const key = decodeURIComponent(pathname);
    if (request.method === 'PUT') {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const source = request.headers['x-amz-copy-source'];
      const from = source && files.get('/' + decodeURIComponent(String(source).split('?')[0]).replace(/^\//, ''));
      if (source && !from) { response.writeHead(404); return response.end(); }
      const file = from ?? { bytes: Buffer.concat(chunks), type: request.headers['content-type'] ?? 'application/octet-stream' };
      const etag = `"${createHash('md5').update(file.bytes).digest('hex')}"`;
      files.set(key, { ...file, etag });
      response.writeHead(200, { etag, 'content-type': 'application/xml' });
      return response.end(source ? `<CopyObjectResult><ETag>${etag}</ETag><LastModified>${new Date().toISOString()}</LastModified></CopyObjectResult>` : '');
    }
    if (request.method === 'DELETE') { files.delete(key); response.writeHead(204); return response.end(); }
    const file = files.get(key);
    if (!file) { response.writeHead(404, { 'content-type': 'application/xml' }); return response.end(request.method === 'HEAD' ? undefined : '<Error><Code>NoSuchKey</Code></Error>'); }
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), file.bytes.length - 1) : file.bytes.length - 1;
    response.writeHead(range ? 206 : 200, {
      'content-type': file.type, 'content-length': end - start + 1, etag: file.etag, 'accept-ranges': 'bytes', 'last-modified': new Date().toUTCString(),
      ...(range ? { 'content-range': `bytes ${start}-${end}/${file.bytes.length}` } : {}),
    });
    response.end(request.method === 'HEAD' ? undefined : file.bytes.subarray(start, end + 1));
  });
  await new Promise(resolve => server.listen(port, 'localhost', resolve));
  return { close: () => server.close() };
}
