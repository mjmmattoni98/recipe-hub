"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PantryItem } from "@/lib/pantry";
import { pantryToCsv, pantryToText } from "@/lib/pantry-export";
import { Copy, Download, FileDown } from "lucide-react";
import { toast } from "sonner";

/** Always the whole pantry, whatever the filters show. */
export function PantryExportMenu({
  items,
  today,
}: Readonly<{ items: readonly PantryItem[]; today: string }>) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pantryToText(items));
      toast.success("Despensa copiada");
    } catch {
      toast.error("No se pudo copiar la despensa.");
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([pantryToCsv(items)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `despensa-${today}.csv`;
    link.click();
    // Some browsers read the file after the click returns
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline">
          <Download aria-hidden="true" />
          Exportar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => void copy()}>
          <Copy aria-hidden="true" />
          Copiar como texto
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={download}>
          <FileDown aria-hidden="true" />
          Descargar CSV (Excel)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
