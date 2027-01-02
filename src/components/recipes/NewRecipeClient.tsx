"use client";

import { RecipeForm, type RecipeFormValues } from "@/components/RecipeForm";
import { parsePantryDraft, readPantryDraft } from "@/lib/pantry-draft";
import { api } from "@/trpc/react";
import { useRouter } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/layout/PageHeader";

const subscribeToNothing = () => () => undefined;

export function NewRecipeClient({
  fromPantry,
}: Readonly<{ fromPantry: boolean }>) {
  const router = useRouter();
  const utils = api.useUtils();
  // The server can't see the draft, so after a reload it arrives on hydration
  const storedDraft = useSyncExternalStore(
    subscribeToNothing,
    () => (fromPantry ? readPantryDraft() : null),
    () => null,
  );
  const draft = useMemo(() => parsePantryDraft(storedDraft), [storedDraft]);

  const createRecipe = api.recipe.create.useMutation({
    onSuccess: () => {
      toast.success("Receta creada con éxito");
      router.push("/");
      router.refresh();
      void utils.recipe.getAll.invalidate();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const handleSubmit = async (values: RecipeFormValues) => {
    createRecipe.mutate(values);
  };

  return (
    <main id="main-content">
      <PageHeader
        lead={<BackLink />}
        eyebrow="Recetario"
        title={
          <>
            Nueva <em className="text-primary">receta</em>
          </>
        }
        description="Con lo marcado con * ya se puede guardar; lo demás se puede completar luego."
      />
      <div className="page">
        <div className="max-w-5xl">
          {draft ? (
            <p className="text-muted-foreground mb-6 text-sm">
              Receta generada por IA con tu despensa. Revísala y añade una foto
              antes de guardar.
            </p>
          ) : null}
          <RecipeForm
            // Only read on mount, so another draft needs another form
            key={storedDraft}
            defaultValues={draft}
            onSubmit={handleSubmit}
            isSubmitting={createRecipe.isPending}
            submitLabel="Guardar receta"
          />
        </div>
      </div>
    </main>
  );
}
