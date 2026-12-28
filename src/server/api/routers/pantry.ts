import {
  MAX_PANTRY_NAME_LENGTH,
  MAX_PANTRY_QUANTITY,
  MAX_RECEIPT_ITEMS,
  PANTRY_LOCATIONS,
  PANTRY_UNITS,
  type PantryItem,
} from "@/lib/pantry";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { PantryItem as PantryItemRow } from "../../../../generated/prisma/client";

const itemFields = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(MAX_PANTRY_NAME_LENGTH),
  quantity: z.number().min(0).max(MAX_PANTRY_QUANTITY),
  unit: z.enum(PANTRY_UNITS.map(({ id }) => id)),
  location: z.enum(PANTRY_LOCATIONS.map(({ id }) => id)),
  expiresAt: z.iso.date().nullable(),
});

const toRow = (fields: z.infer<typeof itemFields>) => ({
  ...fields,
  // `@db.Date` columns are read and written as UTC midnight
  expiresAt: fields.expiresAt
    ? new Date(`${fields.expiresAt}T00:00:00.000Z`)
    : null,
});

const toItem = (row: PantryItemRow): PantryItem => ({
  id: row.id,
  name: row.name,
  quantity: row.quantity.toNumber(),
  unit: row.unit,
  location: row.location,
  expiresAt: row.expiresAt?.toISOString().slice(0, 10) ?? null,
});

// Also the answer for another family's item, so ids can't be probed
const itemNotFound = () =>
  new TRPCError({
    code: "NOT_FOUND",
    message: "Ese producto ya no está en la despensa.",
  });

const notAMember = () =>
  new TRPCError({
    code: "FORBIDDEN",
    message: "No perteneces a esta familia.",
  });

export const pantryRouter = createTRPCRouter({
  getItems: protectedProcedure
    .input(z.object({ familyId: z.string() }))
    .query(async ({ ctx, input }) => {
      // Verify membership and fetch the items in one parallel round trip.
      const [membership, items] = await Promise.all([
        ctx.db.familyMember.findUnique({
          where: {
            familyId_userId: {
              familyId: input.familyId,
              userId: ctx.session.user.id,
            },
          },
          select: { id: true },
        }),
        ctx.db.pantryItem.findMany({
          where: { familyId: input.familyId },
        }),
      ]);

      if (!membership) throw notAMember();

      // Sorted here: the database collation may put "Ñoquis" after "Zumo"
      return items
        .map(toItem)
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name, "es") ||
            (a.expiresAt ?? "9999").localeCompare(b.expiresAt ?? "9999"),
        );
    }),

  createItem: protectedProcedure
    .input(itemFields.extend({ familyId: z.string() }))
    .mutation(async ({ ctx, input: { familyId, ...fields } }) => {
      const membership = await ctx.db.familyMember.findUnique({
        where: {
          familyId_userId: { familyId, userId: ctx.session.user.id },
        },
        select: { id: true },
      });
      if (!membership) throw notAMember();

      const row = await ctx.db.pantryItem.create({
        data: { familyId, ...toRow(fields) },
      });
      return toItem(row);
    }),

  // A whole shopping trip, all or nothing. `restockId` adds the quantity to an
  // item that is already there instead of creating another one.
  addPurchase: protectedProcedure
    .input(
      z.object({
        familyId: z.string(),
        items: z
          .array(itemFields.extend({ restockId: z.string().nullable() }))
          .min(1)
          .max(MAX_RECEIPT_ITEMS),
      }),
    )
    .mutation(async ({ ctx, input: { familyId, items } }) => {
      const membership = await ctx.db.familyMember.findUnique({
        where: {
          familyId_userId: { familyId, userId: ctx.session.user.id },
        },
        select: { id: true },
      });
      if (!membership) throw notAMember();

      const created = items.filter(({ restockId }) => restockId === null);
      const restocked = items
        .filter((item) => item.restockId !== null)
        // Always in the same order, so two purchases can't deadlock
        .sort((a, b) => a.restockId!.localeCompare(b.restockId!));

      await ctx.db.$transaction(async (tx) => {
        for (const { restockId, quantity, unit } of restocked) {
          // The expiry date of something that ran out was the old batch's
          const count = await tx.$executeRaw`
            UPDATE "PantryItem"
            SET "expiresAt" = CASE WHEN "quantity" = 0 THEN NULL ELSE "expiresAt" END,
                "quantity" = LEAST(
                  "quantity" + ${quantity}::numeric,
                  ${MAX_PANTRY_QUANTITY}::numeric
                )
            WHERE "id" = ${restockId}
              AND "familyId" = ${familyId}
              AND "unit" = ${unit}::"PantryUnit"`;
          if (count === 0) {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "La despensa ha cambiado mientras revisabas el ticket. Comprueba la lista y vuelve a guardar.",
            });
          }
        }
        await tx.pantryItem.createMany({
          data: created.map(({ restockId: _, ...fields }) => ({
            familyId,
            ...toRow(fields),
          })),
        });
      });

      return { count: items.length };
    }),

  updateItem: protectedProcedure
    .input(itemFields.extend({ id: z.string() }))
    .mutation(async ({ ctx, input: { id, ...fields } }) => {
      const { count } = await ctx.db.pantryItem.updateMany({
        where: {
          id,
          family: { members: { some: { userId: ctx.session.user.id } } },
        },
        data: toRow(fields),
      });
      if (count === 0) throw itemNotFound();
      return { id };
    }),

  // Takes a change, not a total, so two people using things up at the same
  // time don't overwrite each other.
  adjustQuantity: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        delta: z.number().min(-MAX_PANTRY_QUANTITY).max(MAX_PANTRY_QUANTITY),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const count = await ctx.db.$executeRaw`
        UPDATE "PantryItem" AS item
        SET "quantity" = LEAST(
          GREATEST(item."quantity" + ${input.delta}::numeric, 0),
          ${MAX_PANTRY_QUANTITY}::numeric
        )
        WHERE item."id" = ${input.id}
          AND EXISTS (
            SELECT 1 FROM "FamilyMember" AS member
            WHERE member."familyId" = item."familyId"
              AND member."userId" = ${ctx.session.user.id}
          )`;
      if (count === 0) throw itemNotFound();
      return { id: input.id };
    }),

  deleteItem: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { count } = await ctx.db.pantryItem.deleteMany({
        where: {
          id: input.id,
          family: { members: { some: { userId: ctx.session.user.id } } },
        },
      });
      if (count === 0) throw itemNotFound();
      return { id: input.id };
    }),
});
