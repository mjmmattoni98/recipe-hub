"use client";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { MEAL_TYPES, type MealType } from "@/lib/meal-types";
import { api } from "@/trpc/react";
import { format } from "date-fns";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

function AddToMenuForm({
  recipeId,
  onDone,
}: Readonly<{ recipeId: string; onDone: () => void }>) {
  const router = useRouter();
  const utils = api.useUtils();
  const {
    data: families,
    isLoading,
    isError,
    refetch,
  } = api.family.getMyFamilyOptions.useQuery();
  const [familyId, setFamilyId] = useState("");
  // Only mounted while the dialog is open, so this is always the current day
  const [today] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [date, setDate] = useState(today);
  const [mealType, setMealType] = useState<MealType>("DINNER");

  const scheduleRecipe = api.menu.scheduleRecipe.useMutation({
    onSuccess: () => {
      void utils.menu.getWeeklyMenu.invalidate();
      toast.success("Receta añadida al menú", {
        action: { label: "Ver menú", onClick: () => router.push("/menu") },
      });
      onDone();
    },
    onError: (error) => toast.error(error.message),
  });

  if (isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  if (isError) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground text-sm">
          No se pudieron cargar tus familias.
        </p>
        <Button type="button" variant="outline" onClick={() => void refetch()}>
          Reintentar
        </Button>
      </div>
    );
  }

  const activeFamilyId = familyId || families?.[0]?.id;

  if (!families || !activeFamilyId) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground text-sm">
          El menú se comparte con tu familia. Crea una (o pide que te añadan)
          para empezar a planificar.
        </p>
        <Button asChild>
          <Link href="/family">Ir a Familia</Link>
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        scheduleRecipe.mutate({
          familyId: activeFamilyId,
          recipeId,
          date,
          mealType,
        });
      }}
    >
      {families.length > 1 ? (
        <div className="space-y-2">
          <Label htmlFor="menu-family">Familia</Label>
          <NativeSelect
            id="menu-family"
            name="family"
            className="h-11"
            value={activeFamilyId}
            onChange={(event) => setFamilyId(event.target.value)}
          >
            {families.map((family) => (
              <NativeSelectOption key={family.id} value={family.id}>
                {family.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="menu-date">Día</Label>
        <Input
          id="menu-date"
          name="date"
          type="date"
          required
          min={today}
          className="h-11"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm leading-none font-medium">
          Comida
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {MEAL_TYPES.map((meal) => (
            <label
              key={meal.id}
              className="border-input has-checked:bg-foreground has-checked:text-background has-checked:border-foreground has-focus-visible:ring-ring/50 relative flex h-11 cursor-pointer items-center justify-center rounded-md border text-sm transition-colors has-focus-visible:ring-[3px]"
            >
              <input
                type="radio"
                name="meal"
                value={meal.id}
                checked={mealType === meal.id}
                onChange={() => setMealType(meal.id)}
                className="sr-only"
              />
              {meal.label}
            </label>
          ))}
        </div>
      </fieldset>

      <DialogFooter>
        <Button type="submit" size="lg" disabled={scheduleRecipe.isPending}>
          {scheduleRecipe.isPending ? "Añadiendo…" : "Añadir al menú"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AddToMenuDialog({ recipeId }: Readonly<{ recipeId: string }>) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="rounded-full">
          <CalendarPlus aria-hidden="true" />
          Añadir al menú
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal tracking-tight">
            Añadir al menú
          </DialogTitle>
          <DialogDescription>
            Elige cuándo se cocina. Lo verá toda la familia.
          </DialogDescription>
        </DialogHeader>
        <AddToMenuForm recipeId={recipeId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
