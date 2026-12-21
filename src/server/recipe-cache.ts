import "server-only";

import { db } from "@/server/db";
import {
  CACHE_KEY_VERSION,
  hydrateCachedRecipeDetail,
  isCacheableRecipeId,
  RECIPE_CARD_SELECT,
  RecipeNotFoundSignal,
  runSkipNullCache,
  type PublicRecipeDetail,
  type SerializedPublicRecipeDetail,
} from "@/server/recipe-cache-helpers";
import { revalidateTag, unstable_cache } from "next/cache";

export {
  buildCachedRecipeDetailResult,
  isCacheableRecipeId,
  mergeDefaultRecipePage,
  RECIPE_CARD_SELECT,
  type PublicRecipeCard,
  type PublicRecipeDetail,
} from "@/server/recipe-cache-helpers";

export const RECIPES_CACHE_TAG = "recipes";
export const recipeCacheTag = (id: string) => `recipe:${id}`;

const RECIPE_CACHE_REVALIDATE_SECONDS = 3600;

type QueryDb = Pick<typeof db, "$queryRaw" | "recipe">;

export async function fetchFilterFacets(client: QueryDb) {
  const cuisineRows = await client.$queryRaw<{ cuisine: string }[]>`
    SELECT DISTINCT "cuisine" FROM "Recipe"
  `;

  return {
    cuisines: cuisineRows
      .map((row) => row.cuisine)
      .sort((a, b) => a.localeCompare(b)),
  };
}

export const getCachedFilterFacets = unstable_cache(
  async () => fetchFilterFacets(db),
  ["recipe-filter-facets", CACHE_KEY_VERSION],
  {
    tags: [RECIPES_CACHE_TAG],
    revalidate: RECIPE_CACHE_REVALIDATE_SECONDS,
  },
);

export async function fetchDefaultRecipeList(client: QueryDb, limit: number) {
  const [recipes, total] = await Promise.all([
    client.recipe.findMany({
      take: limit + 1,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: RECIPE_CARD_SELECT,
    }),
    client.recipe.count(),
  ]);

  let nextCursor: string | undefined;
  if (recipes.length > limit) {
    recipes.pop();
    nextCursor = recipes.at(-1)?.id;
  }

  return { items: recipes, nextCursor, total };
}

export const getCachedDefaultRecipeList = unstable_cache(
  async (limit: number) => fetchDefaultRecipeList(db, limit),
  ["recipe-default-list", CACHE_KEY_VERSION],
  {
    tags: [RECIPES_CACHE_TAG],
    revalidate: RECIPE_CACHE_REVALIDATE_SECONDS,
  },
);

export async function fetchPublicRecipeById(
  client: QueryDb,
  id: string,
): Promise<PublicRecipeDetail | null> {
  return client.recipe.findUnique({
    where: { id },
    include: { videoSource: true },
  });
}

export async function getCachedPublicRecipeById(
  id: string,
): Promise<PublicRecipeDetail | null> {
  if (!isCacheableRecipeId(id)) {
    return null;
  }

  // Detail entries are tagged only by `recipe:${id}` so creating or editing one
  // recipe does not flush unrelated cached detail pages. Missing IDs throw
  // `RecipeNotFoundSignal` so Next.js never writes cache entries for 404 probes.
  const cached = await runSkipNullCache<SerializedPublicRecipeDetail>(() =>
    unstable_cache(
      async () => {
        const recipe = await fetchPublicRecipeById(db, id);
        if (!recipe) {
          throw new RecipeNotFoundSignal();
        }
        return recipe;
      },
      ["recipe-by-id", CACHE_KEY_VERSION, id],
      {
        tags: [recipeCacheTag(id)],
        revalidate: RECIPE_CACHE_REVALIDATE_SECONDS,
      },
    )(),
  );

  if (!cached) return null;

  return hydrateCachedRecipeDetail(cached);
}

const getRawCachedSitemapEntries = unstable_cache(
  async () =>
    db.recipe.findMany({
      select: { id: true, updatedAt: true },
    }),
  ["recipe-sitemap-entries", CACHE_KEY_VERSION],
  {
    tags: [RECIPES_CACHE_TAG],
    revalidate: RECIPE_CACHE_REVALIDATE_SECONDS,
  },
);

export async function getCachedRecipeSitemapEntries() {
  const entries = await getRawCachedSitemapEntries();
  return entries.map((entry) => ({
    id: entry.id,
    updatedAt: new Date(entry.updatedAt),
  }));
}

/**
 * Invalidates cached public recipe data immediately so callers see their own
 * writes on the next render/request. Never throws after a committed DB write.
 */
export function revalidateRecipeCache(recipeId?: string) {
  try {
    revalidateTag(RECIPES_CACHE_TAG, { expire: 0 });
    if (recipeId && isCacheableRecipeId(recipeId)) {
      revalidateTag(recipeCacheTag(recipeId), { expire: 0 });
    }
  } catch (error) {
    console.error("Failed to revalidate recipe cache", error);
  }
}
