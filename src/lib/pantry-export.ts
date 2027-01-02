import {
  formatPantryQuantity,
  PANTRY_LOCATIONS,
  pantryUnit,
  type PantryItem,
} from "@/lib/pantry";

const formatDay = (date: string) => date.split("-").reverse().join("/");

/** A list to paste in a chat or a note. What ran out goes last, on its own. */
export function pantryToText(items: readonly PantryItem[]) {
  const inStock = items.filter((item) => item.quantity > 0);
  const sections: { label: string; lines: string[] }[] = PANTRY_LOCATIONS.map(
    ({ id, label }) => ({
      label,
      lines: inStock
        .filter((item) => item.location === id)
        .map(
          ({ name, quantity, unit, expiresAt }) =>
            `- ${name}: ${formatPantryQuantity(quantity, unit)}${
              expiresAt ? ` (caducidad: ${formatDay(expiresAt)})` : ""
            }`,
        ),
    }),
  );
  sections.push({
    label: "Agotado",
    lines: items
      .filter((item) => item.quantity === 0)
      .map(({ name }) => `- ${name}`),
  });

  return sections
    .filter(({ lines }) => lines.length > 0)
    .map(({ label, lines }) => [label, ...lines].join("\n"))
    .join("\n\n");
}

const csvCell = (value: string) => {
  // A spreadsheet would run a name that starts like this as a formula
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/**
 * CSV the way a Spanish spreadsheet opens it: semicolons between columns,
 * decimal commas, and a byte order mark so that accents survive in Excel.
 */
export function pantryToCsv(items: readonly PantryItem[]) {
  const rows = items.map((item) => [
    item.name,
    String(item.quantity).replace(".", ","),
    pantryUnit(item.unit).label,
    PANTRY_LOCATIONS.find(({ id }) => id === item.location)!.label,
    item.expiresAt ? formatDay(item.expiresAt) : "",
  ]);
  const lines = [
    ["Producto", "Cantidad", "Unidad", "Lugar", "Caducidad"],
    ...rows,
  ].map((row) => row.map(csvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
