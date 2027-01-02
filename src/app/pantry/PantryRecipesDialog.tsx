"use client";

import { DifficultyMeter } from "@/components/recipes/DifficultyMeter";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { savePantryDraft } from "@/lib/pantry-draft";
import { api, type RouterOutputs } from "@/trpc/react";
import { Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

type Suggestion = RouterOutputs["ai"]["suggestPantryRecipes"][number];

function SuggestedRecipe({
  suggestion: { recipe, missing },
  onUse,
}: Readonly<{ suggestion: Suggestion; onUse: () => void }>) {
  return (
    <li className="space-y-3 py-5">
      <div>
        <h3 className="font-display text-2xl tracking-tight">{recipe.title}</h3>
        <p className="text-muted-foreground mt-1 text-sm">
          {recipe.description}
        </p>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span>{recipe.prepTime + recipe.cookTime} min</span>
        <span>
          {recipe.servings} {recipe.servings === 1 ? "ración" : "raciones"}
        </span>
        <DifficultyMeter difficulty={recipe.difficulty} />
      </p>
      <p className="text-sm font-medium">
        {missing.length > 0
          ? `Te falta: ${missing.join(", ")}`
          : "Con lo que hay en casa"}
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 underline-offset-4 hover:underline">
          Ver ingredientes y pasos
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {recipe.ingredients.map((ingredient, index) => (
            <li key={index}>{ingredient}</li>
          ))}
        </ul>
        <ol className="mt-4 list-decimal space-y-2 pl-5">
          {recipe.instructions.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </details>
      <Button
        type="button"
        variant="outline"
        aria-label={`Guardar ${recipe.title} en el recetario`}
        onClick={onUse}
      >
        Guardar en el recetario
      </Button>
    </li>
  );
}

export function PantryRecipesDialog({
  familyId,
  today,
}: Readonly<{ familyId: string; today: string }>) {
  const router = useRouter();
  // Out here, so closing the dialog doesn't lose what the model answered
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [seenTitles, setSeenTitles] = useState<string[]>([]);
  const suggest = api.ai.suggestPantryRecipes.useMutation({
    onSuccess: (found) => {
      setSuggestions(found);
      setSeenTitles((titles) =>
        [...titles, ...found.map(({ recipe }) => recipe.title)].slice(-30),
      );
    },
  });

  const openInForm = ({ recipe }: Suggestion) => {
    try {
      savePantryDraft(recipe);
    } catch {
      toast.error("El navegador no ha dejado abrir la receta.");
      return;
    }
    router.push("/new-recipe?from=pantry");
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <Sparkles aria-hidden="true" />
          Ideas de recetas
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal tracking-tight">
            ¿Qué cocinamos?
          </DialogTitle>
          <DialogDescription>
            La IA propone recetas con lo que hay en la despensa, empezando por
            lo que caduca antes.
          </DialogDescription>
        </DialogHeader>

        {suggestions.length > 0 ? (
          <ul className="divide-y border-y">
            {suggestions.map((suggestion, index) => (
              <SuggestedRecipe
                key={`${index}-${suggestion.recipe.title}`}
                suggestion={suggestion}
                onUse={() => openInForm(suggestion)}
              />
            ))}
          </ul>
        ) : null}

        <p className="text-muted-foreground text-sm">
          {suggestions.length > 0
            ? "La IA puede equivocarse: revisa cantidades, alérgenos y tiempos antes de cocinar."
            : "Los productos, sus cantidades y su caducidad se envían a OpenRouter y a un modelo gratuito, que puede guardarlos o usarlos para entrenar. Lo caducado no se usa, y se da por hecho que hay agua, sal, pimienta y aceite."}
        </p>

        <div role="status">
          {suggest.isPending ? (
            <p className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Pensando recetas… Puede tardar hasta un minuto.
            </p>
          ) : null}
        </div>
        {suggest.error ? (
          <p role="alert" className="text-destructive text-sm">
            {suggest.error.message}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            size="lg"
            disabled={suggest.isPending}
            onClick={() =>
              suggest.mutate({ familyId, today, avoid: seenTitles })
            }
          >
            <Sparkles aria-hidden="true" />
            {suggestions.length > 0 ? "Otras ideas" : "Proponer recetas"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
