export const MEAL_TYPES = [
  { id: "BREAKFAST", label: "Desayuno" },
  { id: "LUNCH", label: "Almuerzo" },
  { id: "DINNER", label: "Cena" },
  { id: "SNACK", label: "Snack" },
] as const;

export type MealType = (typeof MEAL_TYPES)[number]["id"];
