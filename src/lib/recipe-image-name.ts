const fileStem = (path: string) =>
  (path.split("/").at(-1) ?? "").replace(/\.[^.]+$/, "");

// Uploads get a timestamp and prisma/optimize-recipe-images.ts adds "-opt-" and
// another one: "gazpacho.png" can end up as "gazpacho-<ms>-opt-<ms>.webp".
const withoutUploadSuffixes = (stem: string) =>
  stem.replace(/-opt-\d+$/, "").replace(/-\d{13}$/, "");

/** Finds an image by its original name, whatever it was renamed to since. */
export function findBlobUrl(
  urlsByFilename: ReadonlyMap<string, string>,
  image: string,
) {
  const exact = urlsByFilename.get(image.split("/").at(-1) ?? "");
  if (exact) return exact;

  const wanted = fileStem(image);
  if (!wanted) return undefined;

  for (const [filename, url] of urlsByFilename) {
    if (withoutUploadSuffixes(fileStem(filename)) === wanted) return url;
  }
  return undefined;
}
