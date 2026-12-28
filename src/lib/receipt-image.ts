import { MAX_RECEIPT_IMAGE_CHARS } from "@/lib/pantry";

// Enough to read small print on a long receipt, while the request stays under
// Vercel's 4.5 MB limit
const MAX_SIDE = 2600;
const MAX_PIXELS = 4_000_000;

/**
 * Turns a photo into a JPEG data URL that is small enough to send. Redrawing
 * it also applies the camera's rotation and drops metadata such as the place
 * where it was taken. Browser only.
 */
export async function receiptImageDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    const scale = Math.min(
      1,
      MAX_SIDE / Math.max(width, height),
      Math.sqrt(MAX_PIXELS / (width * height)),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    // JPEG has no transparency; without this a transparent PNG turns black
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.85, 0.6, 0.4]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= MAX_RECEIPT_IMAGE_CHARS) return dataUrl;
    }
    throw new Error("The photo is too big");
  } finally {
    bitmap.close();
  }
}
