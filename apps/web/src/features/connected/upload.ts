import { api, ApiError } from "./api.ts";
import type { MediaItem } from "./contracts";
import { sessionWorkEpoch } from "./session-recovery.ts";

export function fileKind(file: Pick<File, "type"> & { name?: string }): MediaItem["kind"] | undefined {
  const type = mediaType(file.type, file.name);
  if (type.startsWith("image/") && type !== "image/svg+xml") return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
}
// Browsers name some common formats differently: an iPhone voice memo (.m4a) arrives as
// audio/x-m4a in Chrome and Edge, an MP3 sometimes as audio/mp3 (M-076). Use the standard name.
const TYPE_ALIASES: Record<string, string> = { "audio/x-m4a": "audio/mp4", "audio/m4a": "audio/mp4", "audio/mp4a-latm": "audio/mp4", "audio/x-mp4": "audio/mp4", "audio/mp3": "audio/mpeg", "audio/x-mp3": "audio/mpeg", "audio/mpeg3": "audio/mpeg", "audio/wave": "audio/wav", "audio/vnd.wave": "audio/wav", "audio/x-aac": "audio/aac", "image/jpg": "image/jpeg", "image/pjpeg": "image/jpeg" };
// Some systems give no type at all for a known file; fall back to its extension.
const EXTENSION_TYPES: Record<string, string> = { m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", weba: "audio/webm", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
export const mediaType = (value: string, name = "") => {
  const type = value.toLowerCase().split(";")[0].trim();
  if (type) return TYPE_ALIASES[type] ?? type;
  return EXTENSION_TYPES[name.toLowerCase().split(".").pop() ?? ""] ?? "";
};
const mediaName = (value: string) => value.replace(/[\u0000-\u001f/\\]/g, "_").slice(0, 160);
export type UploadOwner = { accountId: string; userId: string };
type FileInfo = { fileName: string; contentType: string; byteLength: number; kind: MediaItem["kind"] };
type UploadPermission = { id: string; uploadUrl: string; headers: Record<string, string>; expiresInSeconds?: number };
export type UploadResumeResult = { action: "received"; media: MediaItem } | ({ action: "upload" } & UploadPermission & FileInfo);
export type UploadReservation = {
  file: File | null;
  id?: string;
  clientRequestId: string;
  owner?: UploadOwner;
  info: FileInfo;
  uploadUrl?: string;
  headers?: Record<string, string>;
  permissionExpiresAt?: number;
  uploaded: boolean;
  needsCheck: boolean;
};
type ReservationRef = { current: UploadReservation | null };
export const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

export function matchesUploadFile(file: File, info: FileInfo): boolean {
  return fileKind(file) === info.kind && file.size === info.byteLength && mediaName(file.name) === info.fileName && mediaType(file.type, file.name) === info.contentType;
}
function checkOwner(reservation: UploadReservation, owner?: UploadOwner) {
  if (reservation.owner && (!owner || reservation.owner.accountId !== owner.accountId || reservation.owner.userId !== owner.userId)) {
    throw new ApiError("Sign in with the account that started this upload to resume it.", 409, "upload_owner_changed");
  }
  if (owner && !reservation.owner) reservation.owner = { ...owner };
}
function currentAttempt(signal: AbortSignal, epoch: number) {
  if (signal.aborted || sessionWorkEpoch() !== epoch) throw new DOMException("Upload paused. Sign in and resume this file.", "AbortError");
}
function received(item: MediaItem, id: string) {
  if (item?.id !== id || !["uploaded", "processing", "ready"].includes(item.status)) throw new ApiError("This upload has not been confirmed. Resume it to check again.", 409);
  return item;
}
export function validateUploadTarget(value: string) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) || url.username || url.password) throw new ApiError("The upload destination could not be confirmed.", 502);
  return url.href;
}

async function checkSavedUpload(reservation: UploadReservation, csrfToken: string, signal: AbortSignal): Promise<UploadResumeResult> {
  if (!reservation.id) throw new ApiError("This upload has not been reserved yet.", 409);
  const result = await api<UploadResumeResult>("/api/media/" + encodeURIComponent(reservation.id) + "/resume", { method: "POST", csrfToken, signal, timeoutMs: 60000, body: {} });
  if (result.action === "received") received(result.media, reservation.id);
  else if (result.action === "upload" && result.id === reservation.id) {
    reservation.uploadUrl = validateUploadTarget(result.uploadUrl);
    reservation.headers = result.headers;
    reservation.permissionExpiresAt = Date.now() + (result.expiresInSeconds ?? 600) * 1000;
    reservation.info = { fileName: result.fileName, contentType: result.contentType, byteLength: result.byteLength, kind: result.kind };
    reservation.uploaded = false;
    reservation.needsCheck = false;
  } else throw new ApiError("The saved upload could not be confirmed. Please try again.", 502);
  return result;
}

/** Checks server custody before asking for another File; useful after navigation or sign-in. */
export async function resumeUpload(item: MediaItem, csrfToken: string, signal: AbortSignal, resume: ReservationRef, owner?: UploadOwner): Promise<UploadResumeResult> {
  const epoch = sessionWorkEpoch();
  if (resume.current && resume.current.id !== item.id) throw new ApiError("Finish resuming the selected file before choosing another upload.", 409);
  if (!resume.current) resume.current = {
    id: item.id, file: null, clientRequestId: crypto.randomUUID(), owner,
    info: { fileName: item.fileName ?? "", contentType: item.contentType ?? "", byteLength: item.byteLength ?? 0, kind: item.kind },
    uploaded: false, needsCheck: true,
  };
  checkOwner(resume.current, owner);
  currentAttempt(signal, epoch);
  const reservation = resume.current;
  try {
    const result = await checkSavedUpload(reservation, csrfToken, signal);
    currentAttempt(signal, epoch);
    if (result.action === "received") resume.current = null;
    return result;
  } catch (error) { reservation.needsCheck = true; throw error; }
}

async function putFile(file: File, signed: UploadReservation, progress: (percent: number) => void, signal: AbortSignal) {
  const destination = validateUploadTarget(signed.uploadUrl!);
  signed.needsCheck = true; // A rejected/aborted response never proves that storage has no bytes.
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const clean = () => signal.removeEventListener("abort", abort);
    const abort = () => { request.abort(); clean(); reject(new DOMException("Upload paused.", "AbortError")); };
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    request.open("PUT", destination);
    request.withCredentials = false;
    request.timeout = UPLOAD_TIMEOUT_MS;
    for (const [key, value] of Object.entries(signed.headers ?? {})) {
      if (key.toLowerCase() !== "content-length") request.setRequestHeader(key, value);
    }
    request.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    request.onload = () => {
      clean();
      if (request.status >= 200 && request.status < 300) { signed.uploaded = true; signed.needsCheck = false; resolve(); }
      else reject(new ApiError(request.status === 403 ? "The upload permission was rejected. Resume this file to check it and renew permission." : "The file transfer could not be confirmed. Resume this upload to try again.", request.status, "upload_transfer_uncertain"));
    };
    request.onerror = () => { clean(); reject(new ApiError("The file transfer was interrupted. Check your connection, then resume this upload.", 0, "upload_transfer_uncertain")); };
    request.ontimeout = () => { clean(); reject(new ApiError("The file transfer took too long. Resume this upload to check whether it arrived.", 0, "upload_transfer_timeout")); };
    request.onabort = () => { clean(); reject(new DOMException("Upload paused.", "AbortError")); };
    request.send(file);
  });
}

export async function uploadFile(file: File, csrfToken: string, progress: (percent: number) => void, signal: AbortSignal, resume: ReservationRef = { current: null }, owner?: UploadOwner): Promise<MediaItem> {
  const kind = fileKind(file), epoch = sessionWorkEpoch();
  if (!kind || !file.size) throw new ApiError("Choose a non-empty photo, video or audio file.", 400);
  if (file.size > 64 * 1024 * 1024) throw new ApiError("Choose a file up to 64 MB.", 400);
  if (!resume.current) resume.current = {
    file, clientRequestId: crypto.randomUUID(), owner,
    info: { fileName: mediaName(file.name), contentType: mediaType(file.type, file.name), byteLength: file.size, kind },
    uploaded: false, needsCheck: false,
  };
  const signed = resume.current;
  checkOwner(signed, owner);
  if (!matchesUploadFile(file, signed.info)) throw new ApiError("Choose the original file with the same name, format and size to resume this upload.", 400);
  signed.file = file;
  currentAttempt(signal, epoch);
  try {
    if (!signed.id) {
      // Keep the request ID before transport: a lost begin response must reuse the
      // account's reservation instead of allocating and charging another asset.
      const result = await api<UploadPermission | { id: string; resumeRequired: true }>("/api/media/uploads", { method: "POST", csrfToken, signal, body: { ...signed.info, clientRequestId: signed.clientRequestId } });
      signed.id = result.id;
      if ("resumeRequired" in result) signed.needsCheck = true;
      else { signed.uploadUrl = result.uploadUrl; signed.headers = result.headers; signed.permissionExpiresAt = Date.now() + (result.expiresInSeconds ?? 600) * 1000; }
      currentAttempt(signal, epoch);
    }
    if (signed.permissionExpiresAt !== undefined && signed.permissionExpiresAt <= Date.now()) signed.needsCheck = true;
    if (signed.needsCheck) {
      const result = await checkSavedUpload(signed, csrfToken, signal);
      currentAttempt(signal, epoch);
      if (result.action === "received") { resume.current = null; progress(100); return result.media; }
      if (!matchesUploadFile(file, signed.info)) throw new ApiError("Choose the original file with the same name, format and size to resume this upload.", 400);
    }
    if (!signed.uploaded) await putFile(file, signed, progress, signal);
    currentAttempt(signal, epoch);
    progress(100);
    const completed = await api<{ media: MediaItem }>("/api/media/" + encodeURIComponent(signed.id!) + "/complete", { method: "POST", csrfToken, signal, timeoutMs: 60000, body: {} });
    currentAttempt(signal, epoch);
    const item = received(completed.media, signed.id!);
    resume.current = null;
    return item;
  } catch (error) {
    if (signed.id) signed.needsCheck = true;
    if (error instanceof ApiError && error.status === 0 && signed.id && !error.code?.startsWith("upload_transfer")) {
      throw new ApiError("The saved upload could not be confirmed. Resume this file to check it before sending anything again.", 0, "upload_confirmation_uncertain");
    }
    throw error;
  }
}
