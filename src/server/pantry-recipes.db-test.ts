import assert from "node:assert/strict";
import { afterEach, it, mock } from "node:test";

import {
  callersFor,
  createUser,
  describeDatabase,
  withRollback,
  type TestDb,
} from "./test-db";

// Read when the router is first imported. Requests never leave: fetch is mocked.
process.env.OPENROUTER_API_KEY = "test-key";

const today = "2030-01-10";

const recipe = {
  title: "Arroz con huevo",
  description: "Arroz blanco con huevo frito.",
  cuisine: "Española",
  difficulty: "Easy",
  cookTime: 20,
  prepTime: 5,
  servings: 2,
  ingredients: ["200 g de arroz"],
  instructions: ["Cuece el arroz"],
  tags: [],
};

const mockModel = () =>
  mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              recipes: [{ ...recipe, missing: ["Huevos"] }],
            }),
          },
        },
      ],
    }),
  );

async function createPantry(
  tx: TestDb,
  items: { name: string; quantity: number; expiresAt: string | null }[],
) {
  const user = await createUser(tx);
  const family = await tx.family.create({
    data: {
      name: "Casa",
      members: { create: { userId: user.id } },
      pantry: {
        create: items.map(({ expiresAt, ...item }) => ({
          ...item,
          unit: "UNIT" as const,
          location: "PANTRY" as const,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
        })),
      },
    },
  });
  return { user, familyId: family.id };
}

const failsWith = (code: string) => (error: { code?: string }) =>
  error.code === code;

describeDatabase("recipe suggestions from the pantry", () => {
  afterEach(() => mock.restoreAll());

  it("sends only what can be cooked, soonest to expire first", async () => {
    const model = mockModel();
    await withRollback(async (tx) => {
      const { user, familyId } = await createPantry(tx, [
        { name: "Arroz", quantity: 1, expiresAt: null },
        { name: "Agotado", quantity: 0, expiresAt: null },
        { name: "Caducado", quantity: 1, expiresAt: "2030-01-09" },
        { name: "Yogur", quantity: 1, expiresAt: "2030-01-12" },
        { name: "Nata", quantity: 1, expiresAt: today },
      ]);
      const { ai } = await callersFor(tx, user);

      assert.deepEqual(
        await ai.suggestPantryRecipes({
          familyId,
          today,
          avoid: ["Paella mixta"],
        }),
        [{ recipe, missing: ["Huevos"] }],
      );

      const call = model.mock.calls[0]!.arguments as unknown as [
        string,
        { body: string },
      ];
      const { messages } = JSON.parse(call[1].body) as {
        messages: { content: string }[];
      };
      const prompt = messages[1]!.content;
      assert.deepEqual(
        [...prompt.matchAll(/"name":"([^"]+)"/g)].map((match) => match[1]),
        ["Nata", "Yogur", "Arroz"],
      );
      assert.match(prompt, /Paella mixta/);
    });
  });

  it("asks the model nothing for outsiders or an empty pantry", async () => {
    const model = mockModel();
    await withRollback(async (tx) => {
      const { user, familyId } = await createPantry(tx, [
        { name: "Caducado", quantity: 1, expiresAt: "2030-01-09" },
      ]);
      const input = { familyId, today, avoid: [] };

      const outsider = await callersFor(tx, await createUser(tx));
      await assert.rejects(
        outsider.ai.suggestPantryRecipes(input),
        failsWith("FORBIDDEN"),
      );
      const member = await callersFor(tx, user);
      await assert.rejects(
        member.ai.suggestPantryRecipes(input),
        failsWith("BAD_REQUEST"),
      );
      assert.equal(await tx.aiRequest.count({ where: { userId: user.id } }), 0);
    });
    assert.equal(model.mock.callCount(), 0);
  });
});
