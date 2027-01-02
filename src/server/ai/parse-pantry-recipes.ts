import {
  asRecord,
  asStringList,
  extractJsonObject,
  readRecipeDraft,
  RECIPE_DRAFT_JSON_SCHEMA,
  type RecipeDraft,
} from "@/server/ai/parse-recipe-draft";

export const SUGGESTED_RECIPES = 3;

export class PantryRecipesParseError extends Error {
  constructor() {
    super("La IA no ha devuelto recetas completas. Inténtalo de nuevo.");
    this.name = "PantryRecipesParseError";
  }
}

export type PantryRecipe = {
  recipe: RecipeDraft;
  /** Ingredients to buy, as the model sees it */
  missing: string[];
};

export const PANTRY_RECIPES_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    recipes: {
      type: "array",
      items: {
        ...RECIPE_DRAFT_JSON_SCHEMA,
        properties: {
          ...RECIPE_DRAFT_JSON_SCHEMA.properties,
          missing: { type: "array", items: { type: "string" } },
        },
        required: [...RECIPE_DRAFT_JSON_SCHEMA.required, "missing"],
      },
    },
  },
  required: ["recipes"],
};

// An incomplete recipe is dropped instead of losing the good ones with it
export const parsePantryRecipes = (raw: string): PantryRecipe[] => {
  let data: unknown;
  try {
    data = extractJsonObject(raw);
  } catch {
    throw new PantryRecipesParseError();
  }

  const rawRecipes = asRecord(data)?.recipes;
  const recipes = (Array.isArray(rawRecipes) ? rawRecipes : [])
    .flatMap((value: unknown) => {
      const recipe = readRecipeDraft(value);
      if (!recipe) return [];
      const missing = asStringList(asRecord(value)?.missing)
        .slice(0, 20)
        .map((name) => name.slice(0, 100));
      return [{ recipe, missing }];
    })
    .slice(0, SUGGESTED_RECIPES);

  if (recipes.length === 0) throw new PantryRecipesParseError();
  return recipes;
};
