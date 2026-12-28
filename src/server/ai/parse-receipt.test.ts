import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_RECEIPT_ITEMS } from "@/lib/pantry";
import { parseReceipt } from "./parse-receipt";

const read = (...items: unknown[]) => parseReceipt(JSON.stringify({ items }));

describe("parseReceipt", () => {
  it("reads items out of prose and code fences", () => {
    assert.deepEqual(
      parseReceipt(
        'Aquí tienes:\n```json\n{"items":[{"name":" Leche  semi ","quantity":2,"unit":"L","location":"FRIDGE"}]}\n```',
      ),
      [{ name: "Leche semi", quantity: 2, unit: "L", location: "FRIDGE" }],
    );
  });

  it("keeps weighed goods exact by switching to the smaller unit", () => {
    const amounts = read(
      { name: "Plátano", quantity: 0.842, unit: "KG" },
      { name: "Queso", quantity: "0,31", unit: "KG" },
      { name: "Zumo", quantity: 0.333, unit: "L" },
    ).map(({ quantity, unit }) => [quantity, unit]);

    assert.deepEqual(amounts, [
      [842, "G"],
      [0.31, "KG"],
      [333, "ML"],
    ]);
  });

  it("falls back to one unit when the amount makes no sense", () => {
    for (const amount of [
      { quantity: -1, unit: "KG" },
      { quantity: "mucho", unit: "G" },
      { quantity: 3, unit: "docena" },
      { quantity: null, unit: "UNIT" },
      { quantity: 1e12, unit: "UNIT" },
    ]) {
      assert.deepEqual(read({ name: "Pan", ...amount }), [
        { name: "Pan", quantity: 1, unit: "UNIT", location: "PANTRY" },
      ]);
    }
  });

  it("drops lines without a name and caps the list", () => {
    assert.equal(read({ quantity: 1 }, null, "x", { name: "Pan" }).length, 1);
    const many = Array.from({ length: 150 }, () => ({ name: "Pan" }));
    assert.equal(read(...many).length, MAX_RECEIPT_ITEMS);
  });

  it("says so when there is no food or no readable answer", () => {
    assert.throws(() => read(), /No se han encontrado alimentos/);
    assert.throws(() => parseReceipt("{}"), /No se han encontrado alimentos/);
    assert.throws(() => parseReceipt("No veo nada"), /no ha podido leer/);
  });
});
