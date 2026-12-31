import http from "node:http";
import { firstView, withoutSheets } from "@/features/first-view/first-view";
import { FIRST_VIEW_HEADER, firstViewOn, innerPath } from "@/features/first-view/address";

/**
 * M-229: a public page for a visitor, with what they see first in front (next.config.ts sends them here). The
 * page itself is made by this same server exactly as before, from the same address; only its order changes.
 */
export const dynamic = "force-dynamic";

const agent = new http.Agent({ keepAlive: true, maxSockets: 200 });
/** Set once for a connection, or worked out again for what is sent from here. */
const OWN = new Set(["connection", "keep-alive", "transfer-encoding", "content-length", "content-encoding", "upgrade", "te", "expect", "accept-encoding", "if-none-match", "if-modified-since"]);
/** next.config.ts puts the rest on this answer too, by the address that the visitor asked for. */
const PASSED_ON = ["content-type", "cache-control", "location", "link", "set-cookie", "x-robots-tag", "retry-after"];

type Answer = { status: number; headers: http.IncomingHttpHeaders; body: string };
// The door that stays open while the server stops (ops/web-connections.mjs), else the ordinary one.
function askOnce(path: string, headers: http.OutgoingHttpHeaders): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = http.get({ agent, host: "127.0.0.1", port: (globalThis as { matlaoInnerPort?: number }).matlaoInnerPort || Number(process.env.PORT) || 3000, path, headers, timeout: 60_000 }, response => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode ?? 502, headers: response.headers, body: Buffer.concat(parts).toString("utf8") }));
    });
    request.on("timeout", () => request.destroy(new Error("The page took too long.")));
    request.on("error", reject);
  });
}
/** A kept connection may close at the very moment it is used again; reading a page twice changes nothing. */
const ask = (path: string, headers: http.OutgoingHttpHeaders) => askOnce(path, headers).catch(error => {
  if (error?.code !== "ECONNRESET" && error?.code !== "EPIPE") throw error;
  return askOnce(path, { ...headers, connection: "close" });
});
/** A sheet's name changes with its content, so first-view.ts reads each one once. */
async function readSheet(path: string) {
  const { status, body } = await ask(path, {});
  if (status !== 200) throw new Error("A style sheet could not be read.");
  return body;
}

export async function GET(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { search } = new URL(request.url);
  const sent: http.OutgoingHttpHeaders = {};
  request.headers.forEach((value, name) => { if (!OWN.has(name)) sent[name] = value; });
  const page = await ask(innerPath((await params).path) + search, { ...sent, [FIRST_VIEW_HEADER]: "1" });
  const headers = new Headers();
  for (const name of PASSED_ON) for (const value of [page.headers[name] ?? []].flat()) headers.append(name, value);
  let body = page.body;
  if (firstViewOn() && page.status === 200 && /^text\/html/i.test(String(page.headers["content-type"]))) {
    // The page as it was made is always good enough to send.
    try { body = await firstView(body, readSheet); } catch { /* sent as it is */ }
    const link = headers.get("link");
    if (link && body !== page.body) {
      const rest = withoutSheets(link);
      if (rest) headers.set("link", rest); else headers.delete("link");
    }
  }
  return new Response(page.status === 204 || page.status === 304 ? null : body, { status: page.status, headers });
}
