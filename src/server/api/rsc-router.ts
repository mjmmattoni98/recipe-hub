import { commentRouter } from "@/server/api/routers/comment";
import { familyRouter } from "@/server/api/routers/family";
import { menuRouter } from "@/server/api/routers/menu";
import { pantryRouter } from "@/server/api/routers/pantry";
import { recipeRouter } from "@/server/api/routers/recipe";
import { createCallerFactory, createTRPCRouter } from "@/server/api/trpc";

/**
 * Subset of `appRouter` for React Server Components.
 *
 * Excludes `aiRouter` (which is client-mutation-only) so server page bundles
 * like `/` and `/recipes/[id]` never trace AI services or native `sharp`/libvips.
 */
export const rscRouter = createTRPCRouter({
  recipe: recipeRouter,
  family: familyRouter,
  comment: commentRouter,
  menu: menuRouter,
  pantry: pantryRouter,
});

export type RscRouter = typeof rscRouter;

export const createRscCaller = createCallerFactory(rscRouter);
