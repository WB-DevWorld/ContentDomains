// Reject unsupported or corrupt local media before it becomes the saved draft.
export function inspectVisualMedia(file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const isVideo = file.type.startsWith("video/");
    const element = isVideo ? document.createElement("video") : new Image();
    let finished = false;
    const finish = (valid: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      element.onload = element.onerror = null;
      if (element instanceof HTMLVideoElement) element.onloadedmetadata = null;
      element.removeAttribute("src");
      if (element instanceof HTMLVideoElement) element.load();
      URL.revokeObjectURL(url);
      if (valid) resolve();
      else
        reject(
          new Error(
            "This browser could not open the file. Try a JPEG, PNG, WebP or a playable video.",
          ),
        );
    };
    const timeout = setTimeout(() => finish(false), 12000);
    element.onerror = () => finish(false);
    if (element instanceof HTMLVideoElement) {
      element.preload = "metadata";
      element.onloadedmetadata = () =>
        finish(element.videoWidth > 0 && element.videoHeight > 0);
    } else {
      element.onload = () =>
        finish(element.naturalWidth > 0 && element.naturalHeight > 0);
    }
    element.src = url;
  });
}
