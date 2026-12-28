export const PANTRY_LOCATIONS = [
  { id: "PANTRY", label: "Despensa" },
  { id: "FRIDGE", label: "Nevera" },
  { id: "FREEZER", label: "Congelador" },
] as const;

export type PantryLocation = (typeof PANTRY_LOCATIONS)[number]["id"];

// `step` is how much one tap on − or + changes the quantity
export const PANTRY_UNITS = [
  { id: "UNIT", label: "unidades", one: "unidad", step: 1 },
  { id: "PACKAGE", label: "paquetes", one: "paquete", step: 1 },
  { id: "G", label: "g", one: "g", step: 100 },
  { id: "KG", label: "kg", one: "kg", step: 0.5 },
  { id: "ML", label: "ml", one: "ml", step: 100 },
  { id: "L", label: "l", one: "l", step: 0.5 },
] as const;

export type PantryUnit = (typeof PANTRY_UNITS)[number]["id"];

export const MAX_PANTRY_NAME_LENGTH = 100;
// The largest value the numeric(8, 2) column holds
export const MAX_PANTRY_QUANTITY = 999_999.99;
export const EXPIRING_SOON_DAYS = 7;
export const MAX_RECEIPT_ITEMS = 100;
export const MAX_RECEIPT_IMAGE_CHARS = 3_000_000;

export type PantryItem = {
  id: string;
  name: string;
  quantity: number;
  unit: PantryUnit;
  location: PantryLocation;
  /** Calendar day as "yyyy-MM-dd" */
  expiresAt: string | null;
};

export type PantryView = "ALL" | PantryLocation | "EXPIRING" | "OUT";

const quantityFormat = new Intl.NumberFormat("es-ES", {
  maximumFractionDigits: 2,
});

export function pantryUnit(unit: PantryUnit) {
  return PANTRY_UNITS.find(({ id }) => id === unit)!;
}

export function formatPantryQuantity(quantity: number, unit: PantryUnit) {
  const { one, label } = pantryUnit(unit);
  return `${quantityFormat.format(quantity)} ${quantity === 1 ? one : label}`;
}

/**
 * Reads "2", "1,5" or "1.5". Null when it isn't a quantity, including "1.000",
 * which could mean either one or a thousand.
 */
export function parsePantryQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,6}(?:[.,]\d{1,2})?$/.test(trimmed)) return null;
  return Number(trimmed.replace(",", "."));
}

export function applyQuantityDelta(quantity: number, delta: number) {
  const next = Math.min(Math.max(quantity + delta, 0), MAX_PANTRY_QUANTITY);
  return Math.round(next * 100) / 100;
}

/** Whole days from `today` to `date`, both "yyyy-MM-dd". Negative if past. */
export function daysUntil(date: string, today: string) {
  // Both parse as UTC midnight, so clock changes can't add or drop a day
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

/** In stock, and already expired or about to. */
export function needsUsingSoon(
  item: Pick<PantryItem, "quantity" | "expiresAt">,
  today: string,
) {
  return (
    item.quantity > 0 &&
    item.expiresAt !== null &&
    daysUntil(item.expiresAt, today) <= EXPIRING_SOON_DAYS
  );
}

// "Plátano" and "platano" are the same search
const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/**
 * The item a purchase could be added to: same product and unit. Prefers one
 * that ran out, since buying it again is what refills it.
 */
export function findRestockTarget(
  items: readonly PantryItem[],
  bought: Pick<PantryItem, "name" | "unit">,
) {
  const matches = items.filter(
    (item) =>
      item.unit === bought.unit &&
      normalize(item.name) === normalize(bought.name),
  );
  return matches.find((item) => item.quantity === 0) ?? matches[0] ?? null;
}

export function filterPantryItems<Item extends PantryItem>(
  items: readonly Item[],
  { view, search, today }: { view: PantryView; search: string; today: string },
) {
  const query = normalize(search);

  return items.filter((item) => {
    if (query && !normalize(item.name).includes(query)) return false;
    if (view === "ALL") return true;
    if (view === "EXPIRING") return needsUsingSoon(item, today);
    if (view === "OUT") return item.quantity === 0;
    return item.location === view;
  });
}
