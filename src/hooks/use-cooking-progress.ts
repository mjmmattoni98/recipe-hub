"use client";

import {
  isProgressExpired,
  readProgress,
  serializeProgress,
} from "@/lib/cooking-progress";
import { useCallback, useSyncExternalStore } from "react";

const KEY_PREFIX = "cooking:";

// Mirrors localStorage. It also keeps the page working when storage is blocked
// or full: progress then lasts as long as the page does, as it would without it.
const snapshots = new Map<string, string | null>();
const listeners = new Map<string, Set<() => void>>();

function loadFromStorage(key: string) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw && !isProgressExpired(raw, Date.now()) ? raw : null;
  } catch {
    return null;
  }
}

function getSnapshot(key: string) {
  let raw = snapshots.get(key);
  if (raw === undefined) {
    raw = loadFromStorage(key);
    snapshots.set(key, raw);
  }
  return raw;
}

const notify = (key: string) => {
  for (const listener of listeners.get(key) ?? []) listener();
};

function removeExpired() {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (!key.startsWith(KEY_PREFIX)) continue;
      const raw = window.localStorage.getItem(key);
      if (raw && isProgressExpired(raw, Date.now())) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage is blocked, so there is nothing to clean up
  }
}

function subscribe(key: string, listener: () => void) {
  let keyListeners = listeners.get(key);
  if (!keyListeners) {
    keyListeners = new Set();
    listeners.set(key, keyListeners);
  }
  if (keyListeners.size === 0) {
    // Re-read on open, so a tab left running for days doesn't show old progress
    snapshots.delete(key);
    removeExpired();
  }
  keyListeners.add(listener);

  // Another tab with the same recipe open
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== key) return;
    snapshots.delete(key);
    listener();
  };
  window.addEventListener("storage", onStorage);

  return () => {
    keyListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function save(key: string, raw: string) {
  snapshots.set(key, raw);
  try {
    window.localStorage.setItem(key, raw);
  } catch {
    // The in-memory copy still holds it
  }
  notify(key);
}

/**
 * Progress for one part of a recipe. Returns the stored value (`null` when there
 * is none; the caller validates its shape) and a setter.
 */
export function useCookingProgress(
  recipeId: string,
  part: "ingredients" | "steps",
  signature: string,
) {
  const key = `${KEY_PREFIX}${recipeId}:${part}`;
  const raw = useSyncExternalStore(
    useCallback((listener) => subscribe(key, listener), [key]),
    () => getSnapshot(key),
    () => null,
  );

  const setValue = useCallback(
    (value: unknown) =>
      save(key, serializeProgress(value, signature, Date.now())),
    [key, signature],
  );

  return [readProgress(raw, signature), setValue] as const;
}
