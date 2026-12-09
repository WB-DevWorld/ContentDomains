import { api, ApiError } from "./api.ts";
import type { MediaItem } from "./contracts";

export function fileKind(file: Pick<File, "type">): MediaItem["kind"] | undefined {
  if (file.type.startsWith("image/") && file.type !== "image/svg+xml") return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
}
export type UploadReservation = { file: File; id: string; uploadUrl: string; headers: Record<string, string>; uploaded: boolean };

export function validateUploadTarget(value: string) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) || url.username || url.password) throw new ApiError("The upload destination could not be confirmed.", 502);
  return url.href;
}

export async function uploadFile(file: File, csrfToken: string, progress: (percent: number) => void, signal: AbortSignal, resume: { current: UploadReservation | null } = { current: null }): Promise<MediaItem> {
  const kind = fileKind(file);
  if (!kind || !file.size) throw new ApiError("Choose a non-empty photo, video or audio file.", 400);
  if (file.size > 64 * 1024 * 1024) throw new ApiError("Choose a file up to 64 MB.", 400);
  if (resume.current?.file !== file) {
    const signed = await api<{ id: string; uploadUrl: string; headers: Record<string, string> }>("/api/media/uploads", { method: "POST", csrfToken, signal, body: { fileName: file.name, contentType: file.type, byteLength: file.size, kind } });
    resume.current = { ...signed, file, uploaded: false };
  }
  const signed = resume.current!;
  const destination = validateUploadTarget(signed.uploadUrl);
  if (!signed.uploaded) await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => { request.abort(); reject(new DOMException("Upload cancelled.", "AbortError")); };
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    const clean = () => signal.removeEventListener("abort", abort);
    request.open("PUT", destination);
    request.withCredentials = false;
    for (const [key, value] of Object.entries(signed.headers)) {
      if (key.toLowerCase() === "content-length") continue;
      request.setRequestHeader(key, value);
    }
    request.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    request.onload = () => { clean(); if (request.status >= 200 && request.status < 300) { signed.uploaded = true; resolve(); } else { if (request.status === 403) resume.current = null; reject(new ApiError("The file could not be uploaded. Please try again.", request.status)); } };
    request.onerror = () => { clean(); reject(new ApiError("The upload was interrupted. Check your connection and try again.", 0)); };
    request.onabort = () => { clean(); reject(new DOMException("Upload cancelled.", "AbortError")); };
    request.send(file);
  });
  progress(100);
  const completed = await api<{ media: MediaItem }>("/api/media/" + encodeURIComponent(signed.id) + "/complete", { method: "POST", csrfToken, signal, timeoutMs: 60000, body: {} });
  resume.current = null;
  return completed.media;
}
