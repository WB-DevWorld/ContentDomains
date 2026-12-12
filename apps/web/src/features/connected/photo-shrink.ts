// Data Saver uploads (owner question, 12 December 2026). The server renders every photo to at
// most 1600 pixels wide and removes its metadata, so sending a phone's 3–8 MB original spends
// data for nothing. With Data Saver on, JPEG and WebP photos are reduced on the device first.
export const SHRINK_LONG_EDGE = 2048;
export const SHRINK_MIN_BYTES = 1_200_000;
const SHRINK_TYPES = new Set(["image/jpeg", "image/webp"]);

/** Whether a photo is worth reducing before upload. PNG, GIF and HEIC are sent unchanged. */
export function shouldShrink(file: Pick<File, "type" | "size">, dataSaver: boolean) {
  return dataSaver && SHRINK_TYPES.has(file.type.toLowerCase()) && file.size >= SHRINK_MIN_BYTES;
}

/** Target size keeping the aspect ratio, never enlarging. */
export function shrinkSize(width: number, height: number, longEdge = SHRINK_LONG_EDGE) {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Returns a smaller copy of the photo, or the original when reducing is not possible or would
 * not save at least a fifth of its size. Never throws: a failed reduction uploads the original.
 */
export async function shrinkPhoto(file: File, dataSaver: boolean): Promise<File> {
  if (!shouldShrink(file, dataSaver) || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const size = shrinkSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width; canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close(); return file; }
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const type = file.type.toLowerCase();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.88));
    if (!blob || blob.type !== type || blob.size > file.size * 0.8) return file;
    return new File([blob], file.name, { type, lastModified: file.lastModified });
  } catch {
    return file;
  }
}
