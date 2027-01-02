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
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  findRestockTarget,
  formatPantryQuantity,
  MAX_PANTRY_NAME_LENGTH,
  PANTRY_LOCATIONS,
  PANTRY_UNITS,
  parsePantryQuantity,
  type PantryItem,
  type PantryLocation,
  type PantryUnit,
} from "@/lib/pantry";
import { receiptImageDataUrl } from "@/lib/receipt-image";
import { cn } from "@/lib/utils";
import { api, type RouterOutputs } from "@/trpc/react";
import { Camera, ImageIcon, Loader2 } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

type Line = {
  key: number;
  included: boolean;
  name: string;
  quantity: string;
  unit: PantryUnit;
  location: PantryLocation;
  /** Null until the person chooses; see `restockTarget` */
  restock: boolean | null;
};

const toLines = (items: RouterOutputs["ai"]["readReceipt"]): Line[] =>
  items.map((item, key) => ({
    ...item,
    key,
    included: true,
    quantity: String(item.quantity).replace(".", ","),
    restock: null,
  }));

// By default a purchase refills what ran out, but doesn't join what is still
// there: the new one may expire on another day.
const restockTarget = (line: Line, items: readonly PantryItem[]) => {
  const target = findRestockTarget(items, line);
  return {
    target,
    restock: target !== null && (line.restock ?? target.quantity === 0),
  };
};

const isValid = (line: Line) =>
  Boolean(line.name.trim()) && parsePantryQuantity(line.quantity) !== null;

function ReceiptLine({
  line,
  items,
  showErrors,
  onChange,
}: Readonly<{
  line: Line;
  items: readonly PantryItem[];
  showErrors: boolean;
  onChange: (changes: Partial<Line>) => void;
}>) {
  const errorId = useId();
  const { target, restock } = restockTarget(line, items);
  const nameInvalid = showErrors && !line.name.trim();
  const quantityInvalid =
    showErrors && parsePantryQuantity(line.quantity) === null;
  const hasError = line.included && (nameInvalid || quantityInvalid);
  const label = line.name.trim() || "producto sin nombre";

  return (
    <li className="flex gap-3 py-4">
      <input
        type="checkbox"
        checked={line.included}
        onChange={(event) => onChange({ included: event.target.checked })}
        aria-label={`Incluir ${label}`}
        className="accent-primary mt-2.5 size-5 shrink-0 cursor-pointer"
      />
      <fieldset
        disabled={!line.included}
        className={cn(
          "min-w-0 flex-1 space-y-2",
          !line.included && "opacity-50",
        )}
      >
        <legend className="sr-only">{label}</legend>
        <Input
          aria-label="Producto"
          autoComplete="off"
          maxLength={MAX_PANTRY_NAME_LENGTH}
          value={line.name}
          onChange={(event) => onChange({ name: event.target.value })}
          aria-invalid={line.included && nameInvalid}
          aria-describedby={hasError ? errorId : undefined}
        />
        <div className="grid grid-cols-[3.25rem_6rem_1fr] gap-2 sm:grid-cols-[4.5rem_1fr_1fr] [&_svg]:right-2 [&>[data-slot=native-select-wrapper]]:w-full">
          <Input
            aria-label="Cantidad"
            className="px-2"
            inputMode="decimal"
            autoComplete="off"
            value={line.quantity}
            onChange={(event) => onChange({ quantity: event.target.value })}
            aria-invalid={line.included && quantityInvalid}
            aria-describedby={hasError ? errorId : undefined}
          />
          <NativeSelect
            aria-label="Unidad"
            className="pr-6 pl-2"
            value={line.unit}
            onChange={(event) =>
              onChange({ unit: event.target.value as PantryUnit })
            }
          >
            {PANTRY_UNITS.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Dónde está"
            className="pr-6 pl-2"
            value={restock && target ? target.location : line.location}
            disabled={restock}
            onChange={(event) =>
              onChange({ location: event.target.value as PantryLocation })
            }
          >
            {PANTRY_LOCATIONS.map((option) => (
              <NativeSelectOption key={option.id} value={option.id}>
                {option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {hasError ? (
          <p id={errorId} className="text-destructive text-sm">
            {nameInvalid
              ? "Escribe el nombre del producto."
              : "Escribe una cantidad, por ejemplo 2 o 1,5."}
          </p>
        ) : null}
        {target ? (
          <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
            <input
              type="checkbox"
              checked={restock}
              onChange={(event) => onChange({ restock: event.target.checked })}
              className="accent-primary size-4 shrink-0"
            />
            {target.quantity === 0
              ? "Reponer el que está agotado"
              : `Sumar a lo que ya hay (${formatPantryQuantity(target.quantity, target.unit)})`}
          </label>
        ) : null}
      </fieldset>
    </li>
  );
}

type ReceiptFlowProps = {
  familyId: string;
  items: readonly PantryItem[];
  onDone: () => void;
};

function ReceiptFlow({ familyId, items, onDone }: Readonly<ReceiptFlowProps>) {
  const utils = api.useUtils();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const readReceipt = api.ai.readReceipt.useMutation();
  const addPurchase = api.pantry.addPurchase.useMutation({
    onSuccess: ({ count }) => {
      toast.success(
        count === 1
          ? "1 producto añadido a la despensa"
          : `${count} productos añadidos a la despensa`,
      );
      onDone();
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => void utils.pantry.getItems.invalidate(),
  });

  const read = (dataUrl: string) =>
    readReceipt.mutate(
      { image: dataUrl },
      { onSuccess: (found) => setLines(toLines(found)) },
    );

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    readReceipt.reset();
    setPreparing(true);
    try {
      const dataUrl = await receiptImageDataUrl(file);
      setImage(dataUrl);
      read(dataUrl);
    } catch {
      setImage(null);
      toast.error("No se pudo abrir la foto. Prueba con un JPG o un PNG.");
    } finally {
      setPreparing(false);
    }
  };

  if (!lines) {
    const busy = preparing || readReceipt.isPending;
    const fileInputProps = {
      type: "file",
      accept: "image/jpeg,image/png,image/webp",
      className: "hidden",
      onChange: (event: ChangeEvent<HTMLInputElement>) => {
        void handleFile(event.target.files?.[0]);
        // So picking the same file again still counts as a change
        event.target.value = "";
      },
    };

    return (
      <div className="space-y-4">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal tracking-tight">
            Escanear ticket
          </DialogTitle>
          <DialogDescription>
            La IA busca los alimentos y tú los revisas antes de guardarlos.
          </DialogDescription>
        </DialogHeader>

        {image ? (
          // A data URL made in this browser: nothing for next/image to optimize
          // oxlint-disable-next-line next/no-img-element
          <img
            src={image}
            alt="Foto del ticket"
            className="bg-muted mx-auto max-h-64 rounded-md object-contain"
          />
        ) : null}

        <p className="text-muted-foreground text-sm">
          La foto se envía a OpenRouter y a un modelo gratuito, que puede
          guardarla o usarla para entrenar. Tapa antes los datos personales,
          como la tarjeta o el número de socio. Recipe Hub no la guarda.
        </p>

        <div role="status">
          {busy ? (
            <p className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Leyendo el ticket… Puede tardar hasta un minuto.
            </p>
          ) : null}
        </div>
        {readReceipt.error ? (
          <p role="alert" className="text-destructive text-sm">
            {readReceipt.error.message}
          </p>
        ) : null}

        {/* Two inputs: Android's photo picker has no camera option, and
            `capture` skips the gallery */}
        <input
          {...fileInputProps}
          ref={cameraRef}
          capture="environment"
          aria-label="Hacer foto del ticket"
        />
        <input
          {...fileInputProps}
          ref={galleryRef}
          aria-label="Elegir foto del ticket"
        />
        <DialogFooter>
          {image && readReceipt.isError ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => read(image)}
            >
              Reintentar
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={() => galleryRef.current?.click()}
          >
            <ImageIcon aria-hidden="true" />
            {image ? "Elegir otra foto" : "Elegir foto"}
          </Button>
          {/* Computers ignore `capture`, so there it would only repeat the other */}
          <Button
            type="button"
            size="lg"
            className="hidden pointer-coarse:inline-flex"
            disabled={busy}
            onClick={() => cameraRef.current?.click()}
          >
            <Camera aria-hidden="true" />
            {image ? "Hacer otra foto" : "Hacer foto"}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const included = lines.filter((line) => line.included);

  const save = () => {
    if (!included.every(isValid)) {
      setShowErrors(true);
      // After the render that marks them
      requestAnimationFrame(() =>
        listRef.current
          ?.querySelector<HTMLElement>("[aria-invalid=true]")
          ?.focus(),
      );
      return;
    }
    addPurchase.mutate({
      familyId,
      items: included.map((line) => {
        const { target, restock } = restockTarget(line, items);
        return {
          name: line.name.trim(),
          quantity: parsePantryQuantity(line.quantity)!,
          unit: line.unit,
          location: line.location,
          expiresAt: null,
          restockId: restock && target ? target.id : null,
        };
      }),
    });
  };

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (included.length > 0 && !addPurchase.isPending) save();
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-display text-3xl font-normal tracking-tight">
          Revisa el ticket
        </DialogTitle>
        <DialogDescription>
          La IA puede equivocarse. Corrige o desmarca lo que haga falta. La
          caducidad la puedes añadir después en cada producto.
        </DialogDescription>
      </DialogHeader>
      <ul ref={listRef} className="divide-y border-y">
        {lines.map((line) => (
          <ReceiptLine
            key={line.key}
            line={line}
            items={items}
            showErrors={showErrors}
            onChange={(changes) =>
              setLines((current) =>
                current!.map((other) =>
                  other.key === line.key ? { ...other, ...changes } : other,
                ),
              )
            }
          />
        ))}
      </ul>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={addPurchase.isPending}
          onClick={onDone}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          size="lg"
          disabled={addPurchase.isPending || included.length === 0}
        >
          {addPurchase.isPending
            ? "Guardando…"
            : `Añadir ${included.length} ${included.length === 1 ? "producto" : "productos"}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ReceiptDialog({
  open,
  onOpenChange,
  ...flow
}: Readonly<
  Omit<ReceiptFlowProps, "onDone"> & {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }
>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        // A stray tap outside would throw the photo and the review away
        onInteractOutside={(event) => event.preventDefault()}
      >
        <ReceiptFlow {...flow} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
