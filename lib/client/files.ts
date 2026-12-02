"use client";

export type PreparedFile = {
  id: string;
  name: string;
  mediaType: string;
  data: string; // base64, no data: prefix
  previewUrl: string | null; // for images
  bytes: number;
};

/** Vercel's request body limit is 4.5 MB; stay safely under it (base64 counted). */
export const MAX_TOTAL_BASE64 = 4_200_000;
const MAX_SIDE = 1800;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not open this image."));
    img.src = url;
  });
}

/** Shrinks a photo so it uploads fast on weak networks while staying readable. */
async function compressImage(file: File): Promise<{ data: string; mediaType: string; previewUrl: string }> {
  const srcUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(srcUrl);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process this image.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { data: dataUrl.split(",")[1], mediaType: "image/jpeg", previewUrl: dataUrl };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

export async function prepareFile(file: File): Promise<PreparedFile> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    if (file.size > 3_000_000) throw new Error(`"${file.name}" is too large. PDFs must be under 3 MB — try photos of the pages instead.`);
    const dataUrl = await readAsDataUrl(file);
    const data = dataUrl.split(",")[1];
    return { id, name: file.name, mediaType: "application/pdf", data, previewUrl: null, bytes: data.length };
  }
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) {
    const { data, mediaType, previewUrl } = await compressImage(file);
    return { id, name: file.name, mediaType, data, previewUrl, bytes: data.length };
  }
  throw new Error(`"${file.name}" is not a photo or PDF.`);
}
