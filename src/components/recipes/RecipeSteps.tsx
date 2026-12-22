"use client";

import { useCookingProgress } from "@/hooks/use-cooking-progress";
import { toggleIndex, toIndexSet } from "@/lib/cooking-progress";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

// Tapping a step marks it done, so a glance at the counter shows where you
// left off, even after a reload.
export function RecipeSteps({
  recipeId,
  instructions,
}: Readonly<{ recipeId: string; instructions: string[] }>) {
  const [stored, setStored] = useCookingProgress(
    recipeId,
    "steps",
    instructions.join("\n"),
  );
  const done = toIndexSet(stored, instructions.length);

  const toggle = (index: number) => setStored([...toggleIndex(done, index)]);

  return (
    <section aria-labelledby="steps-heading">
      <div className="flex items-baseline justify-between gap-4 border-b pb-4">
        <h2
          id="steps-heading"
          className="font-display text-foreground text-4xl tracking-tight md:text-5xl"
        >
          Preparación
        </h2>
        <p className="eyebrow text-muted-foreground">
          {done.size > 0
            ? `${done.size} de ${instructions.length} hechos`
            : `${instructions.length} ${instructions.length === 1 ? "paso" : "pasos"}`}
        </p>
      </div>

      <div className="text-muted-foreground flex min-h-11 items-center justify-between gap-4 border-b text-sm">
        <p>Toca un paso para marcarlo como hecho.</p>
        {done.size > 0 ? (
          <button
            type="button"
            onClick={() => setStored([])}
            className="text-foreground focus-visible:ring-ring/50 min-h-11 shrink-0 cursor-pointer rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px]"
          >
            Empezar de nuevo
          </button>
        ) : null}
      </div>

      <ol>
        {instructions.map((instruction, index) => {
          const isDone = done.has(index);

          return (
            <li key={index} className="border-b">
              <button
                type="button"
                aria-pressed={isDone}
                onClick={() => toggle(index)}
                className="group focus-visible:ring-ring/50 grid w-full cursor-pointer grid-cols-[2.75rem_1fr] gap-4 rounded-sm py-6 text-left outline-none focus-visible:ring-[3px] md:grid-cols-[4rem_1fr] md:py-7"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "font-display text-4xl leading-none tabular-nums transition-colors md:text-5xl",
                    isDone ? "text-muted-foreground/50" : "text-primary",
                  )}
                >
                  {isDone ? (
                    <span className="bg-highlight text-highlight-foreground flex size-9 items-center justify-center rounded-full md:size-11">
                      <Check className="size-5" strokeWidth={2.5} />
                    </span>
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={cn(
                    "pt-1 text-lg leading-relaxed text-pretty transition-colors md:text-xl md:leading-relaxed",
                    isDone ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  <span className="sr-only">Paso {index + 1}: </span>
                  {instruction}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
