"use client";

import { FilterChip } from "@/components/FilterChip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  applyQuantityDelta,
  daysUntil,
  filterPantryItems,
  formatPantryQuantity,
  MAX_PANTRY_QUANTITY,
  needsUsingSoon,
  PANTRY_LOCATIONS,
  pantryUnit,
  type PantryItem,
  type PantryView,
} from "@/lib/pantry";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { Minus, Plus, ScanLine } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PantryExportMenu } from "./PantryExportMenu";
import { PantryItemDialog } from "./PantryItemDialog";
import { PantryRecipesDialog } from "./PantryRecipesDialog";
import { ReceiptDialog } from "./ReceiptDialog";

function expiryLabel(expiresAt: string, today: string) {
  const days = daysUntil(expiresAt, today);
  if (days === 0) return "Caduca hoy";
  if (days === 1) return "Caduca mañana";
  if (days === -1) return "Caducó ayer";

  const sameYear = expiresAt.slice(0, 4) === today.slice(0, 4);
  const date = format(parseISO(expiresAt), sameYear ? "d MMM" : "d MMM yyyy", {
    locale: es,
  });
  return days < 0 ? `Caducó el ${date}` : `Caduca el ${date}`;
}

function PantryRow({
  item,
  today,
  onEdit,
  onAdjust,
}: Readonly<{
  item: PantryItem;
  today: string;
  onEdit: () => void;
  onAdjust: (delta: number) => void;
}>) {
  const { step } = pantryUnit(item.unit);
  const isOut = item.quantity === 0;
  const isUrgent = needsUsingSoon(item, today);
  const isExpired =
    isUrgent && item.expiresAt !== null && daysUntil(item.expiresAt, today) < 0;

  return (
    <li className="flex items-center gap-3 px-5 py-3 md:px-6">
      <button
        type="button"
        onClick={onEdit}
        className="group focus-visible:ring-ring/50 min-w-0 flex-1 cursor-pointer rounded-sm py-1 text-left outline-none focus-visible:ring-[3px]"
      >
        <span
          className={cn(
            "block font-medium break-words underline-offset-4 group-hover:underline",
            isOut && "text-muted-foreground",
          )}
        >
          <span className="sr-only">Editar </span>
          {item.name}
        </span>
        {isOut ? (
          <span className="text-muted-foreground mt-0.5 block text-sm">
            Agotado
          </span>
        ) : item.expiresAt ? (
          <span
            className={cn(
              "mt-0.5 block text-sm",
              isExpired
                ? "text-destructive font-medium"
                : isUrgent
                  ? "text-foreground font-medium"
                  : "text-muted-foreground",
            )}
          >
            {expiryLabel(item.expiresAt, today)}
          </span>
        ) : null}
      </button>

      <div
        role="group"
        aria-label={`Cantidad de ${item.name}`}
        className="flex shrink-0 items-center gap-1"
      >
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="rounded-full"
          aria-label={`Quitar ${formatPantryQuantity(step, item.unit)}`}
          disabled={isOut}
          onClick={() => onAdjust(-step)}
        >
          <Minus aria-hidden="true" />
        </Button>
        <span
          className="w-24 text-center font-mono text-sm tabular-nums"
          aria-live="polite"
        >
          {formatPantryQuantity(item.quantity, item.unit)}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="rounded-full"
          aria-label={`Añadir ${formatPantryQuantity(step, item.unit)}`}
          disabled={item.quantity >= MAX_PANTRY_QUANTITY}
          onClick={() => onAdjust(step)}
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}

function FamilyPantry({ familyId }: Readonly<{ familyId: string }>) {
  const utils = api.useUtils();
  const queryClient = useQueryClient();
  const {
    data: items,
    isError,
    refetch,
  } = api.pantry.getItems.useQuery({ familyId });

  const [view, setView] = useState<PantryView>("ALL");
  const [search, setSearch] = useState("");
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  // Kept after the dialog closes so its text doesn't change mid-animation
  const [editing, setEditing] = useState<PantryItem | null>(null);

  const today = format(new Date(), "yyyy-MM-dd");

  const adjustQuantity = api.pantry.adjustQuantity.useMutation({
    onMutate: async ({ id, delta }) => {
      await utils.pantry.getItems.cancel({ familyId });
      utils.pantry.getItems.setData({ familyId }, (current) =>
        current?.map((item) =>
          item.id === id
            ? { ...item, quantity: applyQuantityDelta(item.quantity, delta) }
            : item,
        ),
      );
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => {
      // During a burst of taps only the last one refetches; an earlier answer
      // would briefly undo the taps still on their way
      const pending = queryClient.isMutating({
        mutationKey: [["pantry", "adjustQuantity"]],
      });
      if (pending <= 1) void utils.pantry.getItems.invalidate();
    },
  });

  const restoreItem = api.pantry.createItem.useMutation({
    onSuccess: () => void utils.pantry.getItems.invalidate(),
    onError: (error) => toast.error(error.message),
  });

  const deleteItem = api.pantry.deleteItem.useMutation({
    onError: (error) => toast.error(error.message),
    onSettled: () => void utils.pantry.getItems.invalidate(),
  });

  const handleDelete = ({ id, ...fields }: PantryItem) =>
    deleteItem.mutate(
      { id },
      {
        onSuccess: () =>
          toast.success(`${fields.name}: eliminado de la despensa`, {
            action: {
              label: "Deshacer",
              onClick: () => restoreItem.mutate({ familyId, ...fields }),
            },
          }),
      },
    );

  const openDialog = (item: PantryItem | null) => {
    setEditing(item);
    setDialogOpen(true);
  };

  if (!items) {
    return isError ? (
      <div className="space-y-4">
        <p className="text-muted-foreground">No se pudo cargar la despensa.</p>
        <Button type="button" variant="outline" onClick={() => void refetch()}>
          Reintentar
        </Button>
      </div>
    ) : (
      <Skeleton className="h-80 w-full rounded-lg" />
    );
  }

  const countOf = (target: PantryView) =>
    filterPantryItems(items, { view: target, search: "", today }).length;
  const views: { id: PantryView; label: string }[] = [
    { id: "ALL", label: "Todo" },
    ...PANTRY_LOCATIONS,
    { id: "EXPIRING", label: "Caduca pronto" },
    { id: "OUT", label: "Agotado" },
  ];
  const visible = filterPantryItems(items, { view, search, today });
  const sections = PANTRY_LOCATIONS.map((location) => ({
    ...location,
    items: visible.filter((item) => item.location === location.id),
  })).filter((section) => section.items.length > 0);

  return (
    <div className="space-y-6">
      {items.length === 0 ? (
        <div className="mx-auto max-w-md rounded-lg border border-dashed px-6 py-16 text-center">
          <p className="font-display text-4xl tracking-tight">
            La despensa está vacía.
          </p>
          <p className="text-muted-foreground mt-3 text-pretty">
            Apunta lo que hay en casa para saber qué tenéis y qué caduca antes.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button type="button" onClick={() => openDialog(null)}>
              <Plus aria-hidden="true" />
              Añadir producto
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setReceiptOpen(true)}
            >
              <ScanLine aria-hidden="true" />
              Escanear ticket
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-3">
            <search className="min-w-0 flex-1 sm:max-w-sm">
              <Input
                type="search"
                name="search"
                aria-label="Buscar en la despensa"
                placeholder="Buscar en la despensa…"
                autoComplete="off"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </search>
            <Button
              type="button"
              variant="outline"
              className="ml-auto"
              onClick={() => setReceiptOpen(true)}
            >
              <ScanLine aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Escanear ticket</span>
            </Button>
            <Button type="button" onClick={() => openDialog(null)}>
              <Plus aria-hidden="true" />
              Añadir<span className="hidden sm:inline"> producto</span>
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <PantryRecipesDialog familyId={familyId} today={today} />
            <PantryExportMenu items={items} today={today} />
          </div>

          <div
            role="group"
            aria-label="Filtrar productos"
            className="flex flex-wrap gap-2"
          >
            {views.map(({ id, label }) => (
              <FilterChip
                key={id}
                label={`${label} (${countOf(id)})`}
                isActive={view === id}
                onClick={() => setView(id)}
              />
            ))}
          </div>

          {sections.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center">
              No hay productos que coincidan.
            </p>
          ) : (
            sections.map((section) => (
              <section
                key={section.id}
                aria-labelledby={`pantry-${section.id}`}
                className="bg-card rounded-lg border"
              >
                <div className="flex items-baseline justify-between gap-4 border-b px-5 py-4 md:px-6">
                  <h2
                    id={`pantry-${section.id}`}
                    className="font-display text-3xl tracking-tight"
                  >
                    {section.label}
                  </h2>
                  <p className="eyebrow text-muted-foreground shrink-0">
                    {section.items.length}{" "}
                    {section.items.length === 1 ? "producto" : "productos"}
                  </p>
                </div>
                <ul className="divide-y">
                  {section.items.map((item) => (
                    <PantryRow
                      key={item.id}
                      item={item}
                      today={today}
                      onEdit={() => openDialog(item)}
                      onAdjust={(delta) =>
                        adjustQuantity.mutate({ id: item.id, delta })
                      }
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}

      <ReceiptDialog
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
        familyId={familyId}
        items={items}
      />
      <PantryItemDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        familyId={familyId}
        item={editing}
        defaultLocation={
          PANTRY_LOCATIONS.find(({ id }) => id === view)?.id ?? "PANTRY"
        }
        onDelete={handleDelete}
      />
    </div>
  );
}

export function PantryPageClient() {
  const { data: families, isLoading } =
    api.family.getMyFamilyOptions.useQuery();
  const [selectedFamilyId, setSelectedFamilyId] = useState("");
  const activeFamilyId = selectedFamilyId || families?.[0]?.id;

  if (isLoading) {
    return (
      <div className="page">
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    );
  }

  if (!families || !activeFamilyId) {
    return (
      <div className="page">
        <div className="mx-auto max-w-md rounded-lg border border-dashed px-6 py-16 text-center">
          <p className="font-display text-4xl tracking-tight">
            Primero, una familia.
          </p>
          <p className="text-muted-foreground mt-3 text-pretty">
            La despensa se comparte con tu familia. Crea una (o pide que te
            añadan) para empezar a llenarla.
          </p>
          <Button asChild className="mt-6">
            <Link href="/family">Ir a Familia</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="page space-y-6">
      {families.length > 1 ? (
        <label className="flex items-center gap-3">
          <span className="eyebrow text-muted-foreground">Familia</span>
          <NativeSelect
            value={activeFamilyId}
            onChange={(event) => setSelectedFamilyId(event.target.value)}
            className="min-w-44"
          >
            {families.map((family) => (
              <NativeSelectOption key={family.id} value={family.id}>
                {family.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      <FamilyPantry key={activeFamilyId} familyId={activeFamilyId} />
    </div>
  );
}
