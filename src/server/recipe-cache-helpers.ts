import { canDeleteRecipe } from "@/lib/recipe-permissions";
import type { RecipeCardItem } from "@/lib/recipe-types";
import type { Prisma } from "../../generated/prisma/client";

export const CACHE_KEY_VERSION = "v1";
export const MAX_CACHEABLE_RECIPE_ID_LENGTH = 128;

export const RECIPE_CARD_SELECT = {
  id: true,
  title: true,
  description: true,
  cuisine: true,
  difficulty: true,
  cookTime: true,
  prepTime: true,
  image: true,
  tags: true,
  videoSource: {
    select: {
      id: true,
      platform: true,
      url: true,
      recipeId: true,
    },
  },
} satisfies Prisma.RecipeSelect;

export type PublicRecipeCard = Prisma.RecipeGetPayload<{
  select: typeof RECIPE_CARD_SELECT;
}>;

export type PublicRecipeDetail = Prisma.RecipeGetPayload<{
  include: { videoSource: true };
}>;

export type SerializedPublicRecipeDetail = Omit<
  PublicRecipeDetail,
  "createdAt" | "updatedAt"
> & {
  createdAt: Date | string;
  updatedAt: Date | string;
};

export type CachedDefaultRecipePage = {
  items: PublicRecipeCard[];
  nextCursor: string | undefined;
  total: number;
};

/**
 * Internal signal thrown inside `unstable_cache` when a recipe ID does not
 * exist so Next.js skips writing a cache entry for missing/random URLs.
 */
export class RecipeNotFoundSignal extends Error {
  constructor() {
    super("Recipe not found");
    this.name = "RecipeNotFoundSignal";
  }
}

export function isCacheableRecipeId(id: string) {
  return id.length > 0 && id.length <= MAX_CACHEABLE_RECIPE_ID_LENGTH;
}

/**
 * `unstable_cache` serializes values through JSON, which turns `Date` fields
 * into ISO strings. Rehydrate them before returning to callers.
 */
export function hydrateCachedRecipeDetail(
  cached: SerializedPublicRecipeDetail,
): PublicRecipeDetail {
  return {
    ...cached,
    createdAt:
      cached.createdAt instanceof Date
        ? cached.createdAt
        : new Date(cached.createdAt),
    updatedAt:
      cached.updatedAt instanceof Date
        ? cached.updatedAt
        : new Date(cached.updatedAt),
  };
}

export async function runSkipNullCache<T>(
  loadFromCache: () => Promise<T>,
): Promise<T | null> {
  try {
    return await loadFromCache();
  } catch (error) {
    if (error instanceof RecipeNotFoundSignal) {
      return null;
    }
    throw error;
  }
}

export function buildCachedRecipeDetailResult(
  recipe: PublicRecipeDetail,
  viewer: { id: string; role?: string | null } | null | undefined,
  cookedByMe: boolean,
) {
  const { createdById, ...rest } = recipe;
  return {
    ...rest,
    cookedByMe,
    canDelete: canDeleteRecipe(viewer, { createdById }),
  };
}

export function mergeDefaultRecipePage(
  page: CachedDefaultRecipePage,
  cookedIds: ReadonlySet<string> | null,
) {
  return {
    items: page.items.map((recipe): RecipeCardItem => ({
      ...recipe,
      cookedByMe: cookedIds ? cookedIds.has(recipe.id) : false,
    })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
}
