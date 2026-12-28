import assert from "node:assert/strict";
import { it } from "node:test";

import {
  callersFor,
  createUser,
  describeDatabase,
  withRollback,
  type TestDb,
} from "./test-db";

const milk = {
  name: "Leche",
  quantity: 1.5,
  unit: "L",
  location: "FRIDGE",
  expiresAt: "2030-01-15",
} as const;

async function createHousehold(tx: TestDb) {
  const [admin, member] = [await createUser(tx), await createUser(tx)];
  const family = await tx.family.create({
    data: {
      name: "Casa",
      members: {
        create: [{ userId: admin.id, role: "ADMIN" }, { userId: member.id }],
      },
    },
  });
  return { admin, member, familyId: family.id };
}

const failsWith = (code: string) => (error: { code?: string }) =>
  error.code === code;

describeDatabase("pantry in PostgreSQL", () => {
  it("is shared: any member can add, edit, use up and delete", async () => {
    await withRollback(async (tx) => {
      const { admin, member, familyId } = await createHousehold(tx);
      const { pantry: adminPantry } = await callersFor(tx, admin);
      const { pantry } = await callersFor(tx, member);

      const created = await adminPantry.createItem({ familyId, ...milk });
      assert.deepEqual(created, { id: created.id, ...milk });
      assert.deepEqual(await pantry.getItems({ familyId }), [created]);

      const { id } = created;
      const changes = {
        name: "Leche de avena",
        quantity: 2,
        unit: "PACKAGE",
        location: "PANTRY",
        expiresAt: null,
      } as const;
      await pantry.updateItem({ id, ...changes });
      assert.deepEqual(await adminPantry.getItems({ familyId }), [
        { id, ...changes },
      ]);

      await pantry.deleteItem({ id });
      assert.deepEqual(await adminPantry.getItems({ familyId }), []);
    });
  });

  it("adds up quantity changes exactly and never goes below 0", async () => {
    await withRollback(async (tx) => {
      const { member, familyId } = await createHousehold(tx);
      const { pantry } = await callersFor(tx, member);
      const { id } = await pantry.createItem({
        familyId,
        ...milk,
        quantity: 0.1,
      });
      const quantity = async () =>
        (await pantry.getItems({ familyId }))[0]?.quantity;

      await pantry.adjustQuantity({ id, delta: 0.2 });
      assert.equal(await quantity(), 0.3);
      await pantry.adjustQuantity({ id, delta: -0.5 });
      assert.equal(await quantity(), 0);
      await pantry.adjustQuantity({ id, delta: 999_999.99 });
      await pantry.adjustQuantity({ id, delta: 1 });
      assert.equal(await quantity(), 999_999.99);
    });
  });

  it("adds a purchase: new items, and restocks existing ones", async () => {
    await withRollback(async (tx) => {
      const { member, familyId } = await createHousehold(tx);
      const { pantry } = await callersFor(tx, member);
      const stocked = await pantry.createItem({ familyId, ...milk });
      const out = await pantry.createItem({
        familyId,
        ...milk,
        name: "Nata",
        quantity: 0,
      });
      const bought = { ...milk, quantity: 2, expiresAt: null };

      await pantry.addPurchase({
        familyId,
        items: [
          { ...bought, restockId: stocked.id },
          { ...bought, name: "Nata", restockId: out.id },
          { ...bought, name: "Zumo", restockId: null },
        ],
      });

      const items = await pantry.getItems({ familyId });
      assert.deepEqual(
        items.map((item) => [item.name, item.quantity, item.expiresAt]),
        [
          ["Leche", 3.5, milk.expiresAt],
          ["Nata", 2, null],
          ["Zumo", 2, null],
        ],
      );
    });
  });

  it("saves nothing when part of a purchase can't be saved", async () => {
    await withRollback(async (tx) => {
      const { member, familyId } = await createHousehold(tx);
      const other = await createHousehold(tx);
      const { pantry } = await callersFor(tx, member);
      const { pantry: otherPantry } = await callersFor(tx, other.member);
      const mine = await pantry.createItem({ familyId, ...milk });
      const foreign = await otherPantry.createItem({
        familyId: other.familyId,
        ...milk,
      });

      await assert.rejects(
        pantry.addPurchase({
          familyId,
          items: [
            { ...milk, restockId: null },
            { ...milk, restockId: mine.id },
            { ...milk, restockId: foreign.id },
          ],
        }),
        failsWith("CONFLICT"),
      );
      await assert.rejects(
        otherPantry.addPurchase({
          familyId,
          items: [{ ...milk, restockId: null }],
        }),
        failsWith("FORBIDDEN"),
      );

      assert.deepEqual(await pantry.getItems({ familyId }), [mine]);
      assert.deepEqual(
        await otherPantry.getItems({ familyId: other.familyId }),
        [foreign],
      );
    });
  });

  it("is closed to people outside the family", async () => {
    await withRollback(async (tx) => {
      const { member, familyId } = await createHousehold(tx);
      // Belongs to a family, just not this one
      const { admin: outsider } = await createHousehold(tx);
      const { pantry } = await callersFor(tx, member);
      const { pantry: outside } = await callersFor(tx, outsider);
      const item = await pantry.createItem({ familyId, ...milk });
      const { id } = item;

      await assert.rejects(
        outside.getItems({ familyId }),
        failsWith("FORBIDDEN"),
      );
      await assert.rejects(
        outside.createItem({ familyId, ...milk }),
        failsWith("FORBIDDEN"),
      );
      await assert.rejects(
        outside.updateItem({ id, ...milk, name: "Agua" }),
        failsWith("NOT_FOUND"),
      );
      await assert.rejects(
        outside.adjustQuantity({ id, delta: -1 }),
        failsWith("NOT_FOUND"),
      );
      await assert.rejects(outside.deleteItem({ id }), failsWith("NOT_FOUND"));

      assert.deepEqual(await pantry.getItems({ familyId }), [item]);
    });
  });
});
