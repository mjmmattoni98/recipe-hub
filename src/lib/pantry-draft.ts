import {
  recipeFormSchema,
  type RecipeFormValues,
} from "@/components/recipe-form/form-utils";
import * as z from "zod";

// Carries a suggested recipe from the pantry to the new recipe form. In
// sessionStorage, so it survives a reload and stays in this tab.
const KEY = "pantry-recipe-draft";

// The photo is the one thing a suggestion doesn't have
const draftSchema = recipeFormSchema.extend({ image: z.string() });

export const savePantryDraft = (draft: Omit<RecipeFormValues, "image">) =>
  sessionStorage.setItem(KEY, JSON.stringify({ ...draft, image: "" }));

export const readPantryDraft = () => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    // Storage is blocked
    return null;
  }
};

export const parsePantryDraft = (
  stored: string | null,
): RecipeFormValues | undefined => {
  if (!stored) return undefined;
  try {
    return draftSchema.parse(JSON.parse(stored));
  } catch {
    return undefined;
  }
};
