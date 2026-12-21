export const RECIPE_APPLIANCES = ["airfryer", "mambo"] as const;
export type RecipeAppliance = (typeof RECIPE_APPLIANCES)[number];

export function parseRecipeAppliance(
  value: string | null | undefined,
): RecipeAppliance | null {
  return value === "airfryer" || value === "mambo" ? value : null;
}

export const APPLIANCE_LABELS: Record<RecipeAppliance, string> = {
  airfryer: "Airfryer",
  mambo: "Mambo",
};

export const APPLIANCE_OPTIONS = [
  { label: "Todos", value: null },
  { label: APPLIANCE_LABELS.airfryer, value: "airfryer" },
  { label: APPLIANCE_LABELS.mambo, value: "mambo" },
] satisfies { label: string; value: RecipeAppliance | null }[];
