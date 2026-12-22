"use client";

import { useCookingProgress } from "@/hooks/use-cooking-progress";
import { toggleIndex, toIndexSet } from "@/lib/cooking-progress";
import { scaleIngredient } from "@/lib/scale-ingredient";
import { cn } from "@/lib/utils";
import { Check, Minus, Plus } from "lucide-react";

const MAX_SERVINGS = 99;

type RecipeIngredientsProps = {
  recipeId: string;
  ingredients: string[];
  servings: number;
};

type IngredientsProgress = { checked: number[]; servings: number };

const servingsLabel = (count: number) =>
  `${count} ${count === 1 ? "ración" : "raciones"}`;

export function RecipeIngredients({
  recipeId,
  ingredients,
  servings,
}: Readonly<RecipeIngredientsProps>) {
  const baseServings = Math.max(servings, 1);
  const [storedValue, setStored] = useCookingProgress(
    recipeId,
    "ingredients",
    [baseServings, ...ingredients].join("\n"),
  );
  const stored = storedValue as Partial<IngredientsProgress> | null;
  // Ticking off ingredients while cooking; indexes because lines can repeat
  const checked = toIndexSet(stored?.checked, ingredients.length);
  const storedServings = stored?.servings;
  const targetServings =
    typeof storedServings === "number" &&
    Number.isInteger(storedServings) &&
    storedServings >= 1 &&
    storedServings <= MAX_SERVINGS
      ? storedServings
      : baseServings;

  const factor = targetServings / baseServings;

  const saveProgress = (changes: Partial<IngredientsProgress>) =>
    setStored({
      checked: [...checked],
      servings: targetServings,
      ...changes,
    } satisfies IngredientsProgress);

  const setTargetServings = (next: number) => saveProgress({ servings: next });

  const toggleChecked = (index: number) =>
    saveProgress({ checked: [...toggleIndex(checked, index)] });

  return (
    <section
      aria-labelledby="ingredients-heading"
      className="bg-card rounded-lg border p-6 md:p-7"
    >
      <h2
        id="ingredients-heading"
        className="font-display text-foreground text-4xl tracking-tight"
      >
        Ingredientes
      </h2>

      <div className="mt-5 flex items-center justify-between gap-3 border-y py-3">
        <span className="eyebrow text-muted-foreground">Raciones</span>
        <div
          role="group"
          aria-label="Raciones"
          className="flex items-center gap-1"
        >
          <button
            type="button"
            className="hover:bg-secondary focus-visible:ring-ring/50 flex size-11 cursor-pointer items-center justify-center rounded-full border transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Menos raciones"
            disabled={targetServings <= 1}
            onClick={() => setTargetServings(targetServings - 1)}
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span
            className="min-w-10 text-center font-mono text-base font-medium tabular-nums"
            aria-live="polite"
          >
            <span aria-hidden="true">{targetServings}</span>
            <span className="sr-only">{servingsLabel(targetServings)}</span>
          </span>
          <button
            type="button"
            className="hover:bg-secondary focus-visible:ring-ring/50 flex size-11 cursor-pointer items-center justify-center rounded-full border transition-colors outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Más raciones"
            disabled={targetServings >= MAX_SERVINGS}
            onClick={() => setTargetServings(targetServings + 1)}
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {factor === 1 ? null : (
        <p className="text-muted-foreground mt-3 text-xs">
          Cantidades ajustadas desde {servingsLabel(baseServings)}.{" "}
          <button
            type="button"
            onClick={() => setTargetServings(baseServings)}
            className="text-foreground cursor-pointer underline underline-offset-2"
          >
            Restablecer
          </button>
        </p>
      )}

      <ul className="mt-2">
        {ingredients.map((ingredient, index) => {
          const isChecked = checked.has(index);

          return (
            <li
              key={`ingredient-${index}`}
              className="border-b border-dashed last:border-b-0"
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                onClick={() => toggleChecked(index)}
                className="group focus-visible:ring-ring/50 flex w-full cursor-pointer items-start gap-3 rounded-sm py-3 text-left outline-none focus-visible:ring-[3px]"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                    isChecked
                      ? "bg-primary border-primary text-primary-foreground"
                      : "border-field group-hover:border-foreground/50",
                  )}
                >
                  {isChecked ? (
                    <Check className="size-3" strokeWidth={3} />
                  ) : null}
                </span>
                <span
                  className={cn(
                    "leading-snug first-letter:uppercase",
                    isChecked && "text-muted-foreground line-through",
                  )}
                >
                  {scaleIngredient(ingredient, factor)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
