import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyQuantityDelta,
  daysUntil,
  filterPantryItems,
  findRestockTarget,
  formatPantryQuantity,
  MAX_PANTRY_QUANTITY,
  parsePantryQuantity,
  type PantryItem,
  type PantryView,
} from "./pantry";

const today = "2030-03-28";

const item = (overrides: Partial<PantryItem>): PantryItem => ({
  id: overrides.name ?? "item",
  name: "Arroz",
  quantity: 1,
  unit: "KG",
  location: "PANTRY",
  expiresAt: null,
  ...overrides,
});

describe("parsePantryQuantity", () => {
  it("accepts a comma or a point as the decimal separator", () => {
    assert.equal(parsePantryQuantity("2"), 2);
    assert.equal(parsePantryQuantity(" 1,5 "), 1.5);
    assert.equal(parsePantryQuantity("0.25"), 0.25);
    assert.equal(parsePantryQuantity("0"), 0);
  });

  it("rejects anything else, including an ambiguous 1.000", () => {
    for (const text of ["", "-1", "1.000", "1e3", "dos", "1,", "1000000"]) {
      assert.equal(parsePantryQuantity(text), null, text);
    }
  });
});

describe("applyQuantityDelta", () => {
  it("stays within limits and free of floating point noise", () => {
    assert.equal(applyQuantityDelta(0.1, 0.2), 0.3);
    assert.equal(applyQuantityDelta(50, -100), 0);
    assert.equal(
      applyQuantityDelta(MAX_PANTRY_QUANTITY, 1),
      MAX_PANTRY_QUANTITY,
    );
  });
});

describe("formatPantryQuantity", () => {
  it("uses Spanish decimals and the singular for one", () => {
    assert.equal(formatPantryQuantity(1, "UNIT"), "1 unidad");
    assert.equal(formatPantryQuantity(0, "UNIT"), "0 unidades");
    assert.equal(formatPantryQuantity(1.5, "KG"), "1,5 kg");
  });
});

describe("daysUntil", () => {
  it("counts calendar days, also across a clock change", () => {
    assert.equal(daysUntil("2030-03-28", today), 0);
    assert.equal(daysUntil("2030-04-01", today), 4);
    assert.equal(daysUntil("2030-03-27", today), -1);
  });
});

describe("findRestockTarget", () => {
  const items = [
    item({ id: "stocked", name: "Plátanos", unit: "UNIT" }),
    item({ id: "out", name: "platanos", unit: "UNIT", quantity: 0 }),
    item({ id: "kg", name: "Arroz", unit: "KG" }),
  ];

  it("matches the same name and unit, first what ran out", () => {
    assert.equal(
      findRestockTarget(items, { name: "PLÁTANOS ", unit: "UNIT" })?.id,
      "out",
    );
    assert.equal(
      findRestockTarget(items, { name: "arroz", unit: "KG" })?.id,
      "kg",
    );
  });

  it("doesn't mix units or partial names", () => {
    assert.equal(findRestockTarget(items, { name: "Arroz", unit: "G" }), null);
    assert.equal(findRestockTarget(items, { name: "Arr", unit: "KG" }), null);
  });
});

describe("filterPantryItems", () => {
  const items = [
    item({ name: "Plátanos", expiresAt: "2030-03-27" }),
    item({ name: "Leche", location: "FRIDGE", expiresAt: "2030-04-04" }),
    item({ name: "Yogur", location: "FRIDGE", expiresAt: "2030-04-05" }),
    item({ name: "Huevos", quantity: 0, expiresAt: "2030-03-29" }),
  ];
  const names = (view: PantryView, search = "") =>
    filterPantryItems(items, { view, search, today }).map(({ name }) => name);

  it("filters by place", () => {
    assert.equal(names("ALL").length, 4);
    assert.deepEqual(names("FRIDGE"), ["Leche", "Yogur"]);
    assert.deepEqual(names("FREEZER"), []);
  });

  it("lists what expires within 7 days, but not what ran out", () => {
    assert.deepEqual(names("EXPIRING"), ["Plátanos", "Leche"]);
    assert.deepEqual(names("OUT"), ["Huevos"]);
  });

  it("searches without accents or case, within the view", () => {
    assert.deepEqual(names("ALL", "PLATANO"), ["Plátanos"]);
    assert.deepEqual(names("FRIDGE", "platano"), []);
  });
});
