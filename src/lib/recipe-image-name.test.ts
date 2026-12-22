import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { findBlobUrl } from "./recipe-image-name";

const blobs = (...names: string[]) =>
  new Map(names.map((name) => [name, `https://blob/${name}`]));

describe("findBlobUrl", () => {
  it("prefers the exact filename", () => {
    const urls = blobs("sopa-opt-1797860528308.webp", "sopa.png");
    assert.equal(findBlobUrl(urls, "sopa.png"), "https://blob/sopa.png");
    assert.equal(
      findBlobUrl(urls, "/recipes/sopa.png"),
      "https://blob/sopa.png",
    );
  });

  it("finds an optimized or re-uploaded version", () => {
    for (const name of [
      "sopa-opt-1797860528308.webp",
      "sopa-1793566388988.png",
      "sopa-1793566388988-opt-1797860564879.webp",
    ]) {
      assert.equal(
        findBlobUrl(blobs(name), "sopa.png"),
        `https://blob/${name}`,
      );
    }
  });

  it("does not match a different recipe that starts the same way", () => {
    const urls = blobs("sopa-de-ajo-opt-1797860528308.webp");
    assert.equal(findBlobUrl(urls, "sopa.png"), undefined);
    assert.equal(findBlobUrl(urls, ""), undefined);
  });
});
