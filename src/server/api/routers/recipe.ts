import { RECIPE_APPLIANCES } from "@/lib/recipe-appliances";
import { canDeleteRecipe } from "@/lib/recipe-permissions";
import { MAX_SEARCH_LENGTH } from "@/lib/recipe-search";
import type {
  RecipeCardItem,
  RecipeDifficulty,
  VideoPlatform,
} from "@/lib/recipe-types";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "@/server/api/trpc";
import { db } from "@/server/db";
import { recipeApplianceCondition } from "@/server/recipe-appliance";
import {
  buildCachedRecipeDetailResult,
  fetchFilterFacets,
  getCachedDefaultRecipeList,
  getCachedFilterFacets,
  getCachedPublicRecipeById,
  isCacheableRecipeId,
  mergeDefaultRecipePage,
  RECIPE_CARD_SELECT,
  revalidateRecipeCache,
} from "@/server/recipe-cache";
import {
  deleteRecipeImage,
  resolveRecipeImageUrl,
} from "@/server/recipe-image";
import { recipeSearchCondition } from "@/server/recipe-search";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { Prisma } from "../../../../generated/prisma/client";

// Keeps the author id out of what the public procedures return
const WITHOUT_AUTHOR = { createdById: true } as const;

const recipeApplianceSchema = z.enum(RECIPE_APPLIANCES);

const recipeFilterInput = z.object({
  cursor: z.string().nullish(),
  limit: z.number().int().min(1).max(50).default(12),
  appliance: recipeApplianceSchema.optional(),
  searchQuery: z.string().trim().max(MAX_SEARCH_LENGTH).optional(),
  cuisine: z.array(z.string()).optional(),
  difficulty: z.array(z.enum(["Easy", "Medium", "Hard"])).optional(),
  maxTotalTime: z.number().int().positive().optional(),
  dietaryRestrictions: z.array(z.string()).optional(),
  cookingStatus: z.enum(["all", "cooked", "wantToTry"]).optional(),
});

const recipeInputSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  cuisine: z.string(),
  difficulty: z.enum(["Easy", "Medium", "Hard"]),
  cookTime: z.number().int().min(0),
  prepTime: z.number().int().min(0),
  servings: z.number().int().min(1),
  ingredients: z.array(z.string()),
  instructions: z.array(z.string()),
  image: z.string(),
  tags: z.array(z.string()),
  videoSource: z
    .object({
      platform: z.enum(["YouTube", "Instagram", "TikTok"]),
      url: z.url(),
    })
    .optional(),
});

type RawRecipeCardRow = {
  id: string;
  title: string;
  description: string;
  cuisine: string;
  difficulty: RecipeDifficulty;
  cookTime: number;
  prepTime: number;
  image: string;
  tags: string[];
  videoSourceId: string | null;
  videoSourcePlatform: VideoPlatform | null;
  videoSourceUrl: string | null;
  cookedByMe: boolean;
  totalCount?: number;
};

export const recipeRouter = createTRPCRouter({
  getAll: publicProcedure
    .input(recipeFilterInput)
    .query(async ({ ctx, input: filters }) => {
      const limit = filters.limit;

      // Search, appliance aliases, tag substring matching and combined time
      // need SQL. Push every filter, pagination cursor, and total count into
      // one single SQL round trip instead of resolving IDs in a first query.
      const rawConditions: Prisma.Sql[] = [];
      const searchCondition = recipeSearchCondition(filters.searchQuery ?? "");
      if (searchCondition) rawConditions.push(searchCondition);
      if (filters.appliance) {
        rawConditions.push(recipeApplianceCondition(filters.appliance));
      }
      if (filters.dietaryRestrictions?.length) {
        rawConditions.push(Prisma.sql`(
          SELECT bool_and(
            EXISTS (
              SELECT 1 FROM unnest(r."tags") AS tag
              WHERE tag ILIKE '%' || restriction || '%'
            )
          )
          FROM unnest(${filters.dietaryRestrictions}::text[]) AS restriction
        )`);
      }
      if (filters.maxTotalTime != null) {
        rawConditions.push(
          Prisma.sql`r."prepTime" + r."cookTime" <= ${filters.maxTotalTime}`,
        );
      }

      const isDefaultFirstPage =
        rawConditions.length === 0 &&
        !filters.cursor &&
        !filters.cuisine?.length &&
        !filters.difficulty?.length &&
        (filters.cookingStatus ?? "all") === "all";

      // Fast path for the default home page: reuse the cached public page and
      // only fetch cooked flags for the returned IDs when signed in.
      if (isDefaultFirstPage && ctx.db === db) {
        const [session, cachedPage] = await Promise.all([
          ctx.getSession(),
          getCachedDefaultRecipeList(limit),
        ]);
        const currentUserId = session?.user.id;

        let cookedIds: Set<string> | null = null;
        if (currentUserId && cachedPage.items.length > 0) {
          const cooks = await ctx.db.recipeCook.findMany({
            where: {
              userId: currentUserId,
              recipeId: { in: cachedPage.items.map((item) => item.id) },
            },
            select: { recipeId: true },
          });
          cookedIds = new Set(cooks.map((cook) => cook.recipeId));
        }

        return mergeDefaultRecipePage(cachedPage, cookedIds);
      }

      const session = await ctx.getSession();
      const currentUserId = session?.user.id;

      if (rawConditions.length > 0) {
        if (filters.cuisine?.length) {
          rawConditions.push(
            Prisma.sql`r."cuisine" = ANY(${filters.cuisine}::text[])`,
          );
        }
        if (filters.difficulty?.length) {
          rawConditions.push(
            Prisma.sql`r."difficulty"::text = ANY(${filters.difficulty}::text[])`,
          );
        }
        if (filters.cookingStatus === "cooked" && currentUserId) {
          rawConditions.push(Prisma.sql`EXISTS (
            SELECT 1 FROM "RecipeCook" rc
            WHERE rc."recipeId" = r."id" AND rc."userId" = ${currentUserId}
          )`);
        }
        if (filters.cookingStatus === "wantToTry" && currentUserId) {
          rawConditions.push(Prisma.sql`NOT EXISTS (
            SELECT 1 FROM "RecipeCook" rc
            WHERE rc."recipeId" = r."id" AND rc."userId" = ${currentUserId}
          )`);
        }
        if (filters.cursor) {
          rawConditions.push(Prisma.sql`EXISTS (
            SELECT 1 FROM "Recipe" c
            WHERE c."id" = ${filters.cursor}
              AND (r."createdAt", r."id") < (c."createdAt", c."id")
          )`);
        }

        const cookedByMeSql = currentUserId
          ? Prisma.sql`EXISTS (
              SELECT 1 FROM "RecipeCook" rc
              WHERE rc."recipeId" = r."id" AND rc."userId" = ${currentUserId}
            )`
          : Prisma.sql`false`;

        const totalCountSql = filters.cursor
          ? Prisma.empty
          : Prisma.sql`, COUNT(*) OVER()::int AS "totalCount"`;

        const rows = await ctx.db.$queryRaw<RawRecipeCardRow[]>`
          SELECT
            r."id",
            r."title",
            r."description",
            r."cuisine",
            r."difficulty",
            r."cookTime",
            r."prepTime",
            r."image",
            r."tags",
            vs."id" AS "videoSourceId",
            vs."platform" AS "videoSourcePlatform",
            vs."url" AS "videoSourceUrl",
            ${cookedByMeSql} AS "cookedByMe"
            ${totalCountSql}
          FROM "Recipe" r
          LEFT JOIN "VideoSource" vs ON vs."recipeId" = r."id"
          WHERE ${Prisma.join(rawConditions, " AND ")}
          ORDER BY r."createdAt" DESC, r."id" DESC
          LIMIT ${limit + 1}
        `;

        const total = filters.cursor ? undefined : (rows[0]?.totalCount ?? 0);

        let nextCursor: string | undefined;
        if (rows.length > limit) {
          rows.pop();
          nextCursor = rows.at(-1)?.id;
        }

        return {
          items: rows.map((row): RecipeCardItem => ({
            id: row.id,
            title: row.title,
            description: row.description,
            cuisine: row.cuisine,
            difficulty: row.difficulty,
            cookTime: row.cookTime,
            prepTime: row.prepTime,
            image: row.image,
            tags: row.tags,
            videoSource:
              row.videoSourceId && row.videoSourcePlatform && row.videoSourceUrl
                ? {
                    id: row.videoSourceId,
                    platform: row.videoSourcePlatform,
                    url: row.videoSourceUrl,
                    recipeId: row.id,
                  }
                : null,
            cookedByMe: row.cookedByMe,
          })),
          nextCursor,
          total,
        };
      }

      const where: Prisma.RecipeWhereInput = {
        ...(filters.cuisine?.length
          ? { cuisine: { in: filters.cuisine } }
          : {}),
        ...(filters.difficulty?.length
          ? { difficulty: { in: filters.difficulty } }
          : {}),
        ...(filters.cookingStatus === "cooked" && currentUserId
          ? { cookedBy: { some: { userId: currentUserId } } }
          : {}),
        ...(filters.cookingStatus === "wantToTry" && currentUserId
          ? { cookedBy: { none: { userId: currentUserId } } }
          : {}),
      };

      // The total only changes with the filters, so count once on the first
      // page instead of on every "load more".
      const [recipes, total] = await Promise.all([
        ctx.db.recipe.findMany({
          where,
          take: limit + 1,
          ...(filters.cursor
            ? { cursor: { id: filters.cursor }, skip: 1 }
            : {}),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: {
            ...RECIPE_CARD_SELECT,
            ...(currentUserId
              ? {
                  cookedBy: {
                    where: { userId: currentUserId },
                    select: { id: true },
                  },
                }
              : {}),
          },
        }),
        filters.cursor ? undefined : ctx.db.recipe.count({ where }),
      ]);

      let nextCursor: string | undefined;
      if (recipes.length > limit) {
        recipes.pop();
        // The next query skips its cursor, so use the last returned recipe,
        // not the extra lookahead row (which has not been shown yet).
        nextCursor = recipes.at(-1)?.id;
      }

      return {
        items: recipes.map((recipe): RecipeCardItem => {
          const cookedBy = "cookedBy" in recipe ? recipe.cookedBy : [];
          return {
            id: recipe.id,
            title: recipe.title,
            description: recipe.description,
            cuisine: recipe.cuisine,
            difficulty: recipe.difficulty,
            cookTime: recipe.cookTime,
            prepTime: recipe.prepTime,
            image: recipe.image,
            tags: recipe.tags,
            videoSource: recipe.videoSource,
            cookedByMe: cookedBy.length > 0,
          };
        }),
        nextCursor,
        total,
      };
    }),

  getFilterFacets: publicProcedure.query(async ({ ctx }) => {
    if (ctx.db === db) {
      return getCachedFilterFacets();
    }
    return fetchFilterFacets(ctx.db);
  }),

  // Just what the menu planner's recipe picker shows
  getOptions: protectedProcedure.query(({ ctx }) => {
    return ctx.db.recipe.findMany({
      select: { id: true, title: true, image: true },
      orderBy: { title: "asc" },
    });
  }),

  getById: publicProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      if (!isCacheableRecipeId(input.id)) {
        return null;
      }

      if (ctx.db === db) {
        const [session, recipe] = await Promise.all([
          ctx.getSession(),
          getCachedPublicRecipeById(input.id),
        ]);

        if (!recipe) return null;

        const currentUserId = session?.user.id;
        const cooked = currentUserId
          ? await ctx.db.recipeCook.findUnique({
              where: {
                recipeId_userId: {
                  recipeId: input.id,
                  userId: currentUserId,
                },
              },
              select: { id: true },
            })
          : null;

        return buildCachedRecipeDetailResult(
          recipe,
          session?.user,
          Boolean(cooked),
        );
      }

      const session = await ctx.getSession();
      const currentUserId = session?.user.id;

      if (currentUserId) {
        const recipe = await ctx.db.recipe.findUnique({
          where: { id: input.id },
          include: {
            videoSource: true,
            cookedBy: {
              where: { userId: currentUserId },
              select: { id: true },
            },
          },
        });

        if (!recipe) return null;

        // The author id stays server-side; the page only learns whether the
        // viewer may delete.
        const { cookedBy, createdById, ...rest } = recipe;
        return {
          ...rest,
          cookedByMe: cookedBy.length > 0,
          canDelete: canDeleteRecipe(session.user, { createdById }),
        };
      }

      const recipe = await ctx.db.recipe.findUnique({
        where: { id: input.id },
        omit: WITHOUT_AUTHOR,
        include: { videoSource: true },
      });

      if (!recipe) return null;

      return {
        ...recipe,
        cookedByMe: false,
        canDelete: false,
      };
    }),

  toggleCookedByMe: protectedProcedure
    .input(z.object({ id: z.string(), cooked: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      if (input.cooked) {
        await ctx.db.recipeCook.upsert({
          where: {
            recipeId_userId: {
              recipeId: input.id,
              userId: ctx.session.user.id,
            },
          },
          create: { recipeId: input.id, userId: ctx.session.user.id },
          update: {},
        });
      } else {
        await ctx.db.recipeCook.deleteMany({
          where: { recipeId: input.id, userId: ctx.session.user.id },
        });
      }

      return { success: true };
    }),

  create: protectedProcedure
    .input(recipeInputSchema)
    .mutation(async ({ ctx, input }) => {
      const resolvedImage = await resolveRecipeImageUrl(input.image);

      const created = await ctx.db.recipe.create({
        omit: WITHOUT_AUTHOR,
        data: {
          createdById: ctx.session.user.id,
          title: input.title,
          description: input.description,
          cuisine: input.cuisine,
          difficulty: input.difficulty,
          cookTime: input.cookTime,
          prepTime: input.prepTime,
          servings: input.servings,
          ingredients: input.ingredients,
          instructions: input.instructions,
          image: resolvedImage,
          tags: input.tags,
          videoSource: input.videoSource
            ? {
                create: input.videoSource,
              }
            : undefined,
        },
      });

      if (ctx.db === db) {
        // Creating a recipe only affects lists/facets/sitemap, not existing detail pages.
        revalidateRecipeCache();
      }
      return created;
    }),

  update: protectedProcedure
    .input(recipeInputSchema.extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const resolvedImage = await resolveRecipeImageUrl(input.image);

      // First check if video source exists to decide whether to update or create
      const existingRecipe = await ctx.db.recipe.findUnique({
        where: { id: input.id },
        include: { videoSource: true },
      });

      if (!existingRecipe) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Receta no encontrada",
        });
      }

      const updatedRecipe = await ctx.db.recipe.update({
        where: { id: input.id },
        omit: WITHOUT_AUTHOR,
        data: {
          title: input.title,
          description: input.description,
          cuisine: input.cuisine,
          difficulty: input.difficulty,
          cookTime: input.cookTime,
          prepTime: input.prepTime,
          servings: input.servings,
          ingredients: input.ingredients,
          instructions: input.instructions,
          image: resolvedImage,
          tags: input.tags,
          videoSource: input.videoSource
            ? {
                upsert: {
                  create: input.videoSource,
                  update: input.videoSource,
                },
              }
            : existingRecipe.videoSource
              ? {
                  delete: true,
                }
              : undefined,
        },
      });

      if (ctx.db === db) {
        revalidateRecipeCache(input.id);
      }

      if (existingRecipe.image !== resolvedImage) {
        const usagesOfPreviousImage = await ctx.db.recipe.count({
          where: {
            image: existingRecipe.image,
            NOT: {
              id: input.id,
            },
          },
        });

        if (usagesOfPreviousImage === 0) {
          await deleteRecipeImage(existingRecipe.image).catch((error) => {
            console.error("Failed to delete previous recipe image", error);
          });
        }
      }

      return updatedRecipe;
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Bypass the cookie cache before checking delete authorization so a
      // recently demoted admin or deleted user cannot delete recipes.
      const [freshSession, existingRecipe] = await Promise.all([
        ctx.getSession({ disableCookieCache: true }),
        ctx.db.recipe.findUnique({
          where: { id: input.id },
        }),
      ]);

      if (!freshSession?.user) {
        throw new TRPCError({ code: "UNAUTHORIZED" });
      }

      if (!existingRecipe) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Receta no encontrada",
        });
      }

      if (!canDeleteRecipe(freshSession.user, existingRecipe)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Solo quien creó la receta o un administrador puede eliminarla.",
        });
      }

      await ctx.db.recipe.delete({
        where: { id: input.id },
      });

      if (ctx.db === db) {
        revalidateRecipeCache(input.id);
      }

      const usagesOfDeletedImage = await ctx.db.recipe.count({
        where: {
          image: existingRecipe.image,
        },
      });

      if (usagesOfDeletedImage === 0) {
        await deleteRecipeImage(existingRecipe.image).catch((error) => {
          console.error("Failed to delete recipe image", error);
        });
      }

      return {
        success: true,
      };
    }),
});
