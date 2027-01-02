import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PantryItem } from "./pantry";
import { pantryToCsv, pantryToText } from "./pantry-export";

const item = (overrides: Partial<PantryItem>): PantryItem => ({
  id: "item",
  name: "Arroz",
  quantity: 1,
  unit: "KG",
  location: "PANTRY",
  expiresAt: null,
  ...overrides,
});

describe("pantryToText", () => {
  it("groups by place, with what ran out at the end", () => {
    assert.equal(
      pantryToText([
        item({ name: "Huevos", quantity: 0, unit: "UNIT", location: "FRIDGE" }),
        item({
          name: "Leche",
          quantity: 1.5,
          unit: "L",
          location: "FRIDGE",
          expiresAt: "2030-01-05",
        }),
        item({}),
      ]),
      [
        "Despensa",
        "- Arroz: 1 kg",
        "",
        "Nevera",
        "- Leche: 1,5 l (caducidad: 05/01/2030)",
        "",
        "Agotado",
        "- Huevos",
      ].join("\n"),
    );
  });
});

describe("pantryToCsv", () => {
  it("writes one row per item for a Spanish spreadsheet", () => {
    assert.equal(
      pantryToCsv([item({ quantity: 0.5, expiresAt: "2030-01-05" })]),
      "\uFEFFProducto;Cantidad;Unidad;Lugar;Caducidad\r\nArroz;0,5;kg;Despensa;05/01/2030\r\n",
    );
  });

  it("escapes separators and disarms formulas", () => {
    const rows = pantryToCsv([
      item({ name: 'Pan "de molde"; integral' }),
      item({ name: "=1+1" }),
    ]).split("\r\n");
    assert.match(rows[1]!, /^"Pan ""de molde""; integral";1;/);
    assert.match(rows[2]!, /^'=1\+1;1;/);
  });
});
