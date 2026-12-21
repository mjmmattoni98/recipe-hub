import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildCachedRecipeDetailResult,
  hydrateCachedRecipeDetail,
  isCacheableRecipeId,
  MAX_CACHEABLE_RECIPE_ID_LENGTH,
  mergeDefaultRecipePage,
  RecipeNotFoundSignal,
  runSkipNullCache,
  type PublicRecipeCard,
  type SerializedPublicRecipeDetail,
} from "./recipe-cache-helpers";

const SAMPLE_CARD: PublicRecipeCard = {
  id: "11111111-1111-1111-1111-111111111111",
  title: "Tortilla de patata",
  description: "Clásica con cebolla",
  cuisine: "Española",
  difficulty: "Easy",
  cookTime: 20,
  prepTime: 15,
  image: "https://test.public.blob.vercel-storage.com/recipes/tortilla.webp",
  tags: ["vegetarian"],
  videoSource: null,
};

const SERIALIZED_DETAIL: SerializedPublicRecipeDetail = {
  ...SAMPLE_CARD,
  servings: 4,
  ingredients: ["4 huevos", "3 patatas"],
  instructions: ["Freír", "Cuajar"],
  createdById: "author-1",
  createdAt: "2026-10-01T12:00:00.000Z",
  updatedAt: "2026-10-02T15:30:00.000Z",
};

describe("recipe cache helpers", () => {
  it("rehydrates ISO timestamps from JSON-serialized cached detail rows", () => {
    const hydrated = hydrateCachedRecipeDetail(SERIALIZED_DETAIL);

    assert.ok(hydrated.createdAt instanceof Date);
    assert.ok(hydrated.updatedAt instanceof Date);
    assert.equal(hydrated.createdAt.toISOString(), "2026-10-01T12:00:00.000Z");
    assert.equal(hydrated.updatedAt.toISOString(), "2026-10-02T15:30:00.000Z");
  });

  it("turns RecipeNotFoundSignal into null and rethrows real errors", async () => {
    const missing = await runSkipNullCache(async () => {
      throw new RecipeNotFoundSignal();
    });
    assert.equal(missing, null);

    await assert.rejects(
      runSkipNullCache(async () => {
        throw new Error("db down");
      }),
      /db down/,
    );
  });

  it("rejects empty and overlong IDs from caching", () => {
    assert.equal(isCacheableRecipeId(""), false);
    assert.equal(isCacheableRecipeId(SAMPLE_CARD.id), true);
    assert.equal(
      isCacheableRecipeId("a".repeat(MAX_CACHEABLE_RECIPE_ID_LENGTH)),
      true,
    );
    assert.equal(
      isCacheableRecipeId("a".repeat(MAX_CACHEABLE_RECIPE_ID_LENGTH + 1)),
      false,
    );
  });

  it("computes canDelete and cookedByMe while keeping createdById off the result", () => {
    const hydrated = hydrateCachedRecipeDetail(SERIALIZED_DETAIL);

    const forAuthor = buildCachedRecipeDetailResult(
      hydrated,
      { id: "author-1", role: "user" },
      true,
    );
    assert.equal(forAuthor.canDelete, true);
    assert.equal(forAuthor.cookedByMe, true);
    assert.equal("createdById" in forAuthor, false);

    const forAdmin = buildCachedRecipeDetailResult(
      hydrated,
      { id: "admin-1", role: "admin" },
      false,
    );
    assert.equal(forAdmin.canDelete, true);
    assert.equal(forAdmin.cookedByMe, false);

    const forOther = buildCachedRecipeDetailResult(
      hydrated,
      { id: "other-1", role: "user" },
      false,
    );
    assert.equal(forOther.canDelete, false);

    const forGuest = buildCachedRecipeDetailResult(hydrated, null, false);
    assert.equal(forGuest.canDelete, false);
    assert.equal(forGuest.cookedByMe, false);
  });

  it("merges per-user cooked flags into cached default recipe pages", () => {
    const secondCard: PublicRecipeCard = {
      ...SAMPLE_CARD,
      id: "22222222-2222-2222-2222-222222222222",
      title: "Gazpacho",
    };
    const cachedPage = {
      items: [SAMPLE_CARD, secondCard],
      nextCursor: secondCard.id,
      total: 10,
    };

    const forGuest = mergeDefaultRecipePage(cachedPage, null);
    assert.equal(forGuest.total, 10);
    assert.equal(forGuest.nextCursor, secondCard.id);
    assert.deepEqual(
      forGuest.items.map((item) => item.cookedByMe),
      [false, false],
    );

    const forUser = mergeDefaultRecipePage(
      cachedPage,
      new Set([secondCard.id]),
    );
    assert.equal(forUser.total, 10);
    assert.equal(forUser.nextCursor, secondCard.id);
    assert.deepEqual(
      forUser.items.map((item) => item.cookedByMe),
      [false, true],
    );
  });
});
