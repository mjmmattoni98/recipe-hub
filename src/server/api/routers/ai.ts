import { MAX_RECEIPT_IMAGE_CHARS, type PantryItem } from "@/lib/pantry";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  importSocialRecipe as importSocialRecipeFromUrl,
  SocialImportError,
} from "@/server/ai/import-social-recipe";
import { assertOpenRouterConfigured } from "@/server/ai/openrouter";
import {
  PantryRecipesParseError,
  suggestPantryRecipes,
} from "@/server/ai/pantry-recipes";
import { ReceiptParseError } from "@/server/ai/parse-receipt";
import { RecipeDraftParseError } from "@/server/ai/parse-recipe-draft";
import {
  AiRateLimitError,
  consumeAiRateLimit,
  type AiRateLimitDb,
} from "@/server/ai/rate-limit";
import { readReceipt } from "@/server/ai/receipt";
import { answerRecipeQuestion } from "@/server/ai/recipe-assistant";
import { structureRecipeFromText } from "@/server/ai/recipe-draft";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";

const consumeUserAiQuota = async (db: AiRateLimitDb, userId: string) => {
  try {
    await consumeAiRateLimit(db, userId);
  } catch (error) {
    if (
      error instanceof AiRateLimitError ||
      (error instanceof Error && error.name === "AiRateLimitError")
    ) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: error.message,
      });
    }

    throw error;
  }
};

// Enough to cook from, and it keeps the prompt small for the free models
const MAX_SUGGESTION_ITEMS = 150;

export const aiRouter = createTRPCRouter({
  structureRecipe: protectedProcedure
    .input(
      z.object({
        text: z.string().trim().min(20).max(12_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertOpenRouterConfigured();
      await consumeUserAiQuota(ctx.db, ctx.session.user.id);

      try {
        return await structureRecipeFromText(input.text);
      } catch (error) {
        if (
          error instanceof RecipeDraftParseError ||
          (error instanceof Error && error.name === "RecipeDraftParseError")
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: error.message,
          });
        }

        throw error;
      }
    }),

  askAboutRecipe: protectedProcedure
    .input(
      z.object({
        recipeId: z.string().min(1).max(64),
        question: z.string().trim().min(3).max(500),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertOpenRouterConfigured();

      const recipe = await ctx.db.recipe.findUnique({
        where: { id: input.recipeId },
        select: {
          title: true,
          description: true,
          cuisine: true,
          difficulty: true,
          cookTime: true,
          prepTime: true,
          servings: true,
          ingredients: true,
          instructions: true,
          tags: true,
        },
      });

      if (!recipe) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No se ha encontrado la receta.",
        });
      }

      await consumeUserAiQuota(ctx.db, ctx.session.user.id);

      const answer = await answerRecipeQuestion(recipe, input.question);
      return { answer };
    }),

  // Only reads the photo. Nothing is stored: the person reviews the list and
  // saves it with pantry.addPurchase.
  readReceipt: protectedProcedure
    .input(
      z.object({
        image: z
          .string()
          .startsWith("data:image/jpeg;base64,")
          .max(MAX_RECEIPT_IMAGE_CHARS),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertOpenRouterConfigured();
      await consumeUserAiQuota(ctx.db, ctx.session.user.id);

      try {
        return await readReceipt(input.image);
      } catch (error) {
        if (error instanceof ReceiptParseError) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        throw error;
      }
    }),

  // Nothing is stored: a suggestion can be opened in the new recipe form.
  suggestPantryRecipes: protectedProcedure
    .input(
      z.object({
        familyId: z.string(),
        // The person's own day: the server's may be yesterday
        today: z.iso.date(),
        // Titles already suggested, so that asking again brings new ones
        avoid: z.array(z.string().max(160)).max(30),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const family = await ctx.db.family.findFirst({
        where: {
          id: input.familyId,
          members: { some: { userId: ctx.session.user.id } },
        },
        select: {
          pantry: {
            where: {
              quantity: { gt: 0 },
              // Never suggest cooking with something past its date
              OR: [
                { expiresAt: null },
                {
                  expiresAt: { gte: new Date(`${input.today}T00:00:00.000Z`) },
                },
              ],
            },
            orderBy: [
              { expiresAt: { sort: "asc", nulls: "last" } },
              { name: "asc" },
            ],
            take: MAX_SUGGESTION_ITEMS,
          },
        },
      });
      if (!family) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "No perteneces a esta familia.",
        });
      }
      if (family.pantry.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "No hay nada disponible y sin caducar en la despensa para proponer recetas.",
        });
      }

      assertOpenRouterConfigured();
      await consumeUserAiQuota(ctx.db, ctx.session.user.id);

      const items = family.pantry.map(
        (row): Omit<PantryItem, "id" | "location"> => ({
          name: row.name,
          quantity: row.quantity.toNumber(),
          unit: row.unit,
          expiresAt: row.expiresAt?.toISOString().slice(0, 10) ?? null,
        }),
      );
      try {
        return await suggestPantryRecipes(items, input);
      } catch (error) {
        if (error instanceof PantryRecipesParseError) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        throw error;
      }
    }),

  importSocialRecipe: protectedProcedure
    .input(
      z.object({
        url: z.string().trim().min(8).max(2_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await consumeUserAiQuota(ctx.db, ctx.session.user.id);

      try {
        return await importSocialRecipeFromUrl(input.url);
      } catch (error) {
        if (
          error instanceof SocialImportError ||
          (error instanceof Error && error.name === "SocialImportError")
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: error.message,
          });
        }

        if (
          error instanceof RecipeDraftParseError ||
          (error instanceof Error && error.name === "RecipeDraftParseError")
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: error.message,
          });
        }

        throw error;
      }
    }),
});
