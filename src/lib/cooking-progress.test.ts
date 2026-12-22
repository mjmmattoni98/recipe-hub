import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isProgressExpired,
  PROGRESS_TTL_MS,
  readProgress,
  serializeProgress,
  toggleIndex,
  toIndexSet,
} from "./cooking-progress";

describe("cooking progress", () => {
  it("round-trips a value for the same recipe text", () => {
    const raw = serializeProgress([0, 2], "a\nb\nc", 1000);
    assert.deepEqual(readProgress(raw, "a\nb\nc"), [0, 2]);
  });

  it("drops progress when the recipe text changed", () => {
    const raw = serializeProgress([0], "a\nb", 1000);
    assert.equal(readProgress(raw, "a\nb\nc"), null);
  });

  it("expires after the time limit", () => {
    const raw = serializeProgress([0], "a", 1000);
    assert.equal(isProgressExpired(raw, 1000 + PROGRESS_TTL_MS), false);
    assert.equal(isProgressExpired(raw, 1001 + PROGRESS_TTL_MS), true);
  });

  it("treats unreadable data as missing", () => {
    for (const raw of ["not json", "null", "[]", '{"value":[1]}']) {
      assert.equal(readProgress(raw, ""), null);
      assert.equal(isProgressExpired(raw, 0), true);
    }
    assert.equal(readProgress(null, ""), null);
  });

  it("keeps only indexes that exist in the recipe", () => {
    assert.deepEqual([...toIndexSet([0, 2, 3, -1, 1.5, "1"], 3)], [0, 2]);
    assert.deepEqual([...toIndexSet("nope", 3)], []);
  });

  it("toggles without changing the original set", () => {
    const original = new Set([1]);
    assert.deepEqual([...toggleIndex(original, 1)], []);
    assert.deepEqual([...toggleIndex(original, 2)], [1, 2]);
    assert.deepEqual([...original], [1]);
  });
});
