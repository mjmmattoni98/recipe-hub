/**
 * One-off utility to recompress oversized Vercel Blob recipe photos (especially
 * multi-MB PNGs) into resized WebP blobs and point `Recipe.image` at them.
 *
 * Defaults to a dry run so nothing is modified unless `--apply` is passed.
 * Old blobs are NEVER deleted in the same pass, because Next.js Data Cache
 * entries persist across deploys and may still reference the old URLs. Instead,
 * `--apply` records replaced URLs incrementally into a manifest file so you can
 * delete them safely after bumping `CACHE_KEY_VERSION` and deploying:
 *
 *   pnpm exec tsx prisma/optimize-recipe-images.ts                         # dry run
 *   pnpm exec tsx prisma/optimize-recipe-images.ts --apply                 # upload WebP, update DB, save manifest
 *   # Bump CACHE_KEY_VERSION in src/server/recipe-cache-helpers.ts and deploy, then:
 *   pnpm exec tsx prisma/optimize-recipe-images.ts --delete-from-manifest
 */
import "dotenv/config";

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { del, put } from "@vercel/blob";
import sharp from "sharp";
import { PrismaClient } from "../generated/prisma/client";

const BLOB_HOST_SUFFIX = ".public.blob.vercel-storage.com";
const MAX_DIMENSION = 1600;
const WEBP_QUALITY = 80;
const SKIP_UNDER_BYTES = 250 * 1024;
const DEFAULT_MANIFEST_PATH = "prisma/.optimized-old-blobs.json";
const OPTIMIZED_FILENAME_REGEX = /-opt-\d+\.webp$/i;
const CONVERTIBLE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const deleteFromManifest = argv.includes("--delete-from-manifest");
const manifestFlagIndex = argv.indexOf("--manifest");
const manifestPath = resolve(
  manifestFlagIndex >= 0 && argv[manifestFlagIndex + 1]
    ? argv[manifestFlagIndex + 1]!
    : DEFAULT_MANIFEST_PATH,
);

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});
const prisma = new PrismaClient({ adapter });

const isVercelBlobUrl = (value: string) => {
  try {
    return new URL(value).hostname.endsWith(BLOB_HOST_SUFFIX);
  } catch {
    return false;
  }
};

const isAlreadyOptimizedUrl = (value: string) => {
  try {
    return OPTIMIZED_FILENAME_REGEX.test(new URL(value).pathname);
  } catch {
    return false;
  }
};

const buildWebpPathname = (sourceUrl: string) => {
  const pathname = new URL(sourceUrl).pathname.replace(/^\/+/, "");
  const withoutExt = pathname.replace(/\.[^/.]+$/, "");
  const base = withoutExt.startsWith("recipes/")
    ? withoutExt
    : `recipes/${withoutExt.split("/").at(-1) || "recipe"}`;
  return `${base}-opt-${Date.now()}.webp`;
};

const readExistingManifest = (path: string): string[] => {
  if (!existsSync(path)) return [];
  const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === "string" && isVercelBlobUrl(item))
  ) {
    throw new Error(`Invalid manifest file: ${path}`);
  }
  return parsed;
};

const formatKB = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

async function runDeleteFromManifest() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new Error(
      "BLOB_READ_WRITE_TOKEN is required when using --delete-from-manifest.",
    );
  }

  if (!existsSync(manifestPath)) {
    throw new Error(`Manifest file not found: ${manifestPath}`);
  }

  const urls = readExistingManifest(manifestPath);

  let deleted = 0;
  let skippedInUse = 0;

  for (const url of urls) {
    const remaining = await prisma.recipe.count({ where: { image: url } });
    if (remaining > 0) {
      skippedInUse += 1;
      console.warn(`Skipping still-referenced blob (${remaining}): ${url}`);
      continue;
    }

    await del(url, { token });
    deleted += 1;
    console.log(`[deleted] ${new URL(url).pathname}`);
  }

  console.log(
    `\nManifest cleanup complete: ${deleted} deleted, ${skippedInUse} skipped (still referenced).`,
  );
}

async function runOptimize() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (apply && !token) {
    throw new Error("BLOB_READ_WRITE_TOKEN is required when using --apply.");
  }

  console.log(
    apply
      ? "Running image optimization (--apply)..."
      : "Dry run: inspecting Vercel Blob recipe images (pass --apply to convert)...",
  );

  const recipes = await prisma.recipe.findMany({
    select: { id: true, title: true, image: true },
    orderBy: { createdAt: "asc" },
  });

  const uniqueUrls = [
    ...new Set(recipes.map((recipe) => recipe.image).filter(isVercelBlobUrl)),
  ];

  // Merge into any existing manifest and flush after each conversion so a
  // partial run never loses track of replaced blobs.
  const manifestUrls = apply
    ? new Set(readExistingManifest(manifestPath))
    : null;

  let totalBefore = 0;
  let totalAfter = 0;
  let candidates = 0;
  let converted = 0;

  for (const url of uniqueUrls) {
    const head = await fetch(url, { method: "HEAD" });
    if (!head.ok) {
      console.warn(`Skipping unreachable blob (${head.status}): ${url}`);
      continue;
    }

    const contentType = (head.headers.get("content-type") ?? "")
      .split(";")[0]!
      .trim()
      .toLowerCase();
    const contentLength = Number(head.headers.get("content-length") ?? 0);
    totalBefore += contentLength;

    // Leave animated GIFs, SVGs, AVIFs, blobs we already generated, and
    // already-small WebPs untouched.
    if (
      !CONVERTIBLE_MIME_TYPES.has(contentType) ||
      isAlreadyOptimizedUrl(url)
    ) {
      totalAfter += contentLength;
      continue;
    }

    const alreadySmallWebp =
      contentType === "image/webp" &&
      contentLength > 0 &&
      contentLength <= SKIP_UNDER_BYTES;

    if (alreadySmallWebp) {
      totalAfter += contentLength;
      continue;
    }

    candidates += 1;
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`Failed to download blob (${response.status}): ${url}`);
      totalAfter += contentLength;
      continue;
    }

    const originalBuffer = Buffer.from(await response.arrayBuffer());
    const optimizedBuffer = await sharp(originalBuffer)
      .rotate()
      .resize({
        width: MAX_DIMENSION,
        height: MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();

    if (optimizedBuffer.length >= originalBuffer.length) {
      totalAfter += originalBuffer.length;
      continue;
    }

    totalAfter += optimizedBuffer.length;
    const savedPct = (
      (1 - optimizedBuffer.length / originalBuffer.length) *
      100
    ).toFixed(1);
    const label = new URL(url).pathname.split("/").at(-1) ?? url;

    if (!apply) {
      console.log(
        `[dry-run] ${label}: ${contentType} ${formatKB(originalBuffer.length)} -> webp ${formatKB(optimizedBuffer.length)} (-${savedPct}%)`,
      );
      continue;
    }

    const pathname = buildWebpPathname(url);
    const uploaded = await put(pathname, optimizedBuffer, {
      access: "public",
      token,
      contentType: "image/webp",
      addRandomSuffix: false,
    });

    await prisma.recipe.updateMany({
      where: { image: url },
      data: { image: uploaded.url },
    });

    manifestUrls!.add(url);
    writeFileSync(
      manifestPath,
      `${JSON.stringify([...manifestUrls!], null, 2)}\n`,
    );

    converted += 1;
    console.log(
      `[converted] ${label}: ${formatKB(originalBuffer.length)} -> ${formatKB(optimizedBuffer.length)} (-${savedPct}%)`,
    );
  }

  console.log(
    `\nSummary: ${uniqueUrls.length} unique blobs, ${candidates} candidates, ${converted} converted.`,
  );
  console.log(
    `Total size: ${(totalBefore / (1024 * 1024)).toFixed(2)} MB -> ${(totalAfter / (1024 * 1024)).toFixed(2)} MB`,
  );

  if (apply && converted > 0) {
    console.log(
      `\nManifest updated at ${manifestPath} (${manifestUrls!.size} total URL(s)).`,
    );
    console.log(
      "Bump CACHE_KEY_VERSION in src/server/recipe-cache-helpers.ts and deploy so cached pages stop referencing the old URLs, then run:\n" +
        "  pnpm exec tsx prisma/optimize-recipe-images.ts --delete-from-manifest",
    );
  }
}

async function main() {
  if (apply && deleteFromManifest) {
    throw new Error("Pass either --apply or --delete-from-manifest, not both.");
  }

  if (deleteFromManifest) {
    await runDeleteFromManifest();
  } else {
    await runOptimize();
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
