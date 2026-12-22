// What a cook has ticked off in a recipe, kept in localStorage so it survives a
// reload or the phone dropping the tab. It expires on its own: progress is about
// tonight's dinner, not the next time the recipe is made.

export const PROGRESS_TTL_MS = 12 * 60 * 60 * 1000;

type StoredProgress = {
  // The recipe text the indexes refer to. If the recipe is edited they no longer
  // point at the same lines, so the progress is dropped.
  signature: string;
  savedAt: number;
  value: unknown;
};

function parseStored(raw: string | null): StoredProgress | null {
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as Partial<StoredProgress> | null;
    if (
      typeof stored?.signature !== "string" ||
      typeof stored.savedAt !== "number"
    ) {
      return null;
    }
    return {
      signature: stored.signature,
      savedAt: stored.savedAt,
      value: stored.value,
    };
  } catch {
    return null;
  }
}

export function serializeProgress(
  value: unknown,
  signature: string,
  now: number,
) {
  return JSON.stringify({
    signature,
    savedAt: now,
    value,
  } satisfies StoredProgress);
}

export function isProgressExpired(raw: string, now: number) {
  const stored = parseStored(raw);
  return !stored || now - stored.savedAt > PROGRESS_TTL_MS;
}

export function readProgress(raw: string | null, signature: string): unknown {
  const stored = parseStored(raw);
  return stored?.signature === signature ? stored.value : null;
}

// Stored data can be stale or hand-edited, so only keep indexes that exist
export function toIndexSet(value: unknown, length: number) {
  const indexes = Array.isArray(value) ? value : [];
  return new Set(
    indexes.filter(
      (index): index is number =>
        Number.isInteger(index) && index >= 0 && index < length,
    ),
  );
}

export function toggleIndex(indexes: ReadonlySet<number>, index: number) {
  const next = new Set(indexes);
  if (!next.delete(index)) next.add(index);
  return next;
}
