import {
  MAX_PANTRY_NAME_LENGTH,
  MAX_PANTRY_QUANTITY,
  MAX_RECEIPT_ITEMS,
  PANTRY_LOCATIONS,
  PANTRY_UNITS,
  type PantryLocation,
  type PantryUnit,
} from "@/lib/pantry";
import { extractJsonObject } from "@/server/ai/parse-recipe-draft";

export class ReceiptParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReceiptParseError";
  }
}

export type ReceiptItem = {
  name: string;
  quantity: number;
  unit: PantryUnit;
  location: PantryLocation;
};

export const RECEIPT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          quantity: { type: "number" },
          unit: { type: "string", enum: PANTRY_UNITS.map(({ id }) => id) },
          location: {
            type: "string",
            enum: PANTRY_LOCATIONS.map(({ id }) => id),
          },
        },
        required: ["name", "quantity", "unit", "location"],
      },
    },
  },
  required: ["items"],
};

const SMALLER_UNIT: Partial<Record<PantryUnit, PantryUnit>> = {
  KG: "G",
  L: "ML",
};

const readAmount = (
  rawQuantity: unknown,
  rawUnit: unknown,
): Pick<ReceiptItem, "quantity" | "unit"> => {
  const unit = PANTRY_UNITS.find(({ id }) => id === rawUnit)?.id;
  const quantity =
    typeof rawQuantity === "string"
      ? Number(rawQuantity.replace(",", "."))
      : rawQuantity;

  // Without a usable amount, "one of it" is what the receipt does prove
  if (
    !unit ||
    typeof quantity !== "number" ||
    !(quantity >= 0.001 && quantity <= MAX_PANTRY_QUANTITY)
  ) {
    return { quantity: 1, unit: "UNIT" };
  }

  // The pantry keeps two decimals: 0.842 kg is stored as 842 g
  const rounded = Math.round(quantity * 100) / 100;
  const smaller = SMALLER_UNIT[unit];
  if (smaller && Math.abs(rounded - quantity) > 1e-9) {
    return { quantity: Math.round(quantity * 1000), unit: smaller };
  }
  return { quantity: Math.max(rounded, 0.01), unit };
};

const readItem = (value: unknown): ReceiptItem | null => {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const name =
    typeof record.name === "string"
      ? record.name
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, MAX_PANTRY_NAME_LENGTH)
          .trim()
      : "";
  if (!name) return null;

  return {
    name,
    ...readAmount(record.quantity, record.unit),
    location:
      PANTRY_LOCATIONS.find(({ id }) => id === record.location)?.id ?? "PANTRY",
  };
};

// Lenient about single lines: the person reviews them all before saving, so
// one odd product shouldn't throw the rest of the receipt away.
export const parseReceipt = (raw: string): ReceiptItem[] => {
  let data: unknown;
  try {
    data = extractJsonObject(raw);
  } catch {
    throw new ReceiptParseError(
      "La IA no ha podido leer el ticket. Inténtalo de nuevo o haz otra foto.",
    );
  }

  const rawItems = (data as { items?: unknown }).items;
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .map(readItem)
    .filter((item) => item !== null)
    .slice(0, MAX_RECEIPT_ITEMS);

  if (items.length === 0) {
    throw new ReceiptParseError(
      "No se han encontrado alimentos en la foto. Prueba con más luz y el ticket bien estirado.",
    );
  }
  return items;
};
