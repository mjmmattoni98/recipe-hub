"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  MAX_PANTRY_NAME_LENGTH,
  PANTRY_LOCATIONS,
  PANTRY_UNITS,
  parsePantryQuantity,
  type PantryItem,
  type PantryLocation,
  type PantryUnit,
} from "@/lib/pantry";
import { api } from "@/trpc/react";
import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

type PantryItemFormProps = {
  familyId: string;
  /** Null to add a new item */
  item: PantryItem | null;
  defaultLocation: PantryLocation;
  onDone: () => void;
  onDelete: (item: PantryItem) => void;
};

function PantryItemForm({
  familyId,
  item,
  defaultLocation,
  onDone,
  onDelete,
}: Readonly<PantryItemFormProps>) {
  const utils = api.useUtils();
  const nameRef = useRef<HTMLInputElement>(null);
  const quantityRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(item?.name ?? "");
  const [quantity, setQuantity] = useState(
    String(item?.quantity ?? 1).replace(".", ","),
  );
  const [unit, setUnit] = useState<PantryUnit>(item?.unit ?? "UNIT");
  const [location, setLocation] = useState<PantryLocation>(
    item?.location ?? defaultLocation,
  );
  const [expiresAt, setExpiresAt] = useState(item?.expiresAt ?? "");
  const [errors, setErrors] = useState<{ name?: string; quantity?: string }>(
    {},
  );

  const createItem = api.pantry.createItem.useMutation({
    onSuccess: (created) => {
      toast.success(`${created.name}: añadido a la despensa`);
      void utils.pantry.getItems.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  const updateItem = api.pantry.updateItem.useMutation({
    onSuccess: () => {
      toast.success("Cambios guardados");
      onDone();
    },
    onError: (error) => toast.error(error.message),
    // Also after an error: someone else may have deleted the item
    onSettled: () => void utils.pantry.getItems.invalidate(),
  });
  const pending = createItem.isPending || updateItem.isPending;

  const save = (addAnother: boolean) => {
    const parsedQuantity = parsePantryQuantity(quantity);
    const nextErrors = {
      name: name.trim() ? undefined : "Escribe el nombre del producto.",
      quantity:
        parsedQuantity === null
          ? "Escribe un número, por ejemplo 2 o 1,5."
          : undefined,
    };
    setErrors(nextErrors);
    if (nextErrors.name) {
      nameRef.current?.focus();
      return;
    }
    if (parsedQuantity === null) {
      quantityRef.current?.focus();
      return;
    }

    const fields = {
      name: name.trim(),
      quantity: parsedQuantity,
      unit,
      location,
      expiresAt: expiresAt || null,
    };

    if (item) {
      updateItem.mutate({ id: item.id, ...fields });
      return;
    }
    createItem.mutate(
      { familyId, ...fields },
      {
        onSuccess: () => {
          if (!addAnother) {
            onDone();
            return;
          }
          // Unit and place stay: groceries are put away one place at a time
          setName("");
          setQuantity("1");
          setExpiresAt("");
          nameRef.current?.focus();
        },
      },
    );
  };

  return (
    <form
      className="space-y-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) save(false);
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="pantry-name">Producto</Label>
        <Input
          ref={nameRef}
          id="pantry-name"
          name="name"
          required
          maxLength={MAX_PANTRY_NAME_LENGTH}
          autoComplete="off"
          placeholder="Arroz, leche, tomates…"
          className="h-11"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setErrors((current) => ({ ...current, name: undefined }));
          }}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "pantry-name-error" : undefined}
        />
        {errors.name ? (
          <p id="pantry-name-error" className="text-destructive text-sm">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="pantry-quantity">Cantidad</Label>
            <Input
              ref={quantityRef}
              id="pantry-quantity"
              name="quantity"
              required
              inputMode="decimal"
              autoComplete="off"
              className="h-11"
              value={quantity}
              onChange={(event) => {
                setQuantity(event.target.value);
                setErrors((current) => ({ ...current, quantity: undefined }));
              }}
              aria-invalid={Boolean(errors.quantity)}
              aria-describedby={
                errors.quantity ? "pantry-quantity-error" : undefined
              }
            />
          </div>
          <div className="space-y-2 [&>[data-slot=native-select-wrapper]]:w-full">
            <Label htmlFor="pantry-unit">Unidad</Label>
            <NativeSelect
              id="pantry-unit"
              name="unit"
              className="h-11"
              value={unit}
              onChange={(event) => setUnit(event.target.value as PantryUnit)}
            >
              {PANTRY_UNITS.map((option) => (
                <NativeSelectOption key={option.id} value={option.id}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        {errors.quantity ? (
          <p id="pantry-quantity-error" className="text-destructive text-sm">
            {errors.quantity}
          </p>
        ) : null}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm leading-none font-medium">
          Dónde está
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {PANTRY_LOCATIONS.map((option) => (
            <label
              key={option.id}
              className="border-input has-checked:bg-foreground has-checked:text-background has-checked:border-foreground has-focus-visible:ring-ring/50 relative flex h-11 cursor-pointer items-center justify-center rounded-md border text-sm transition-colors has-focus-visible:ring-[3px]"
            >
              <input
                type="radio"
                name="location"
                value={option.id}
                checked={location === option.id}
                onChange={() => setLocation(option.id)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="pantry-expiry">Fecha de caducidad (opcional)</Label>
        <Input
          id="pantry-expiry"
          name="expiresAt"
          type="date"
          className="h-11"
          value={expiresAt}
          onChange={(event) => setExpiresAt(event.target.value)}
        />
      </div>

      <DialogFooter>
        {item ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="text-destructive hover:text-destructive sm:mr-auto"
            disabled={pending}
            onClick={() => {
              onDelete(item);
              onDone();
            }}
          >
            <Trash2 aria-hidden="true" />
            Eliminar
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={pending}
            onClick={() => save(true)}
          >
            Añadir y seguir
          </Button>
        )}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Guardando…" : item ? "Guardar" : "Añadir"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function PantryItemDialog({
  open,
  onOpenChange,
  ...form
}: Readonly<
  Omit<PantryItemFormProps, "onDone"> & {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }
>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal tracking-tight">
            {form.item ? "Editar producto" : "Añadir producto"}
          </DialogTitle>
          <DialogDescription>
            Lo verá toda la familia en la despensa.
          </DialogDescription>
        </DialogHeader>
        <PantryItemForm {...form} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
