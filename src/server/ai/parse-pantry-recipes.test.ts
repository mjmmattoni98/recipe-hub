import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parsePantryRecipes } from "./parse-pantry-recipes";

const recipe = {
  title: "Arroz con huevo",
  description: "Arroz blanco con huevo frito.",
  cuisine: "Española",
  difficulty: "Easy",
  cookTime: 20,
  prepTime: 5,
  servings: 2,
  ingredients: ["200 g de arroz", "2 huevos"],
  instructions: ["Cuece el arroz", "Fríe los huevos"],
  tags: ["vegetarian"],
};

const parse = (...recipes: unknown[]) =>
  parsePantryRecipes(JSON.stringify({ recipes }));

describe("parsePantryRecipes", () => {
  it("separates the recipe from what has to be bought", () => {
    assert.deepEqual(parse({ ...recipe, missing: [" Tomate ", "", 3] }), [
      { recipe, missing: ["Tomate"] },
    ]);
  });

  it("keeps the complete recipes when another one is broken", () => {
    const titles = parse({ title: "A medias" }, null, recipe).map(
      (suggestion) => suggestion.recipe.title,
    );
    assert.deepEqual(titles, ["Arroz con huevo"]);
  });

  it("never returns more than three", () => {
    assert.equal(parse(recipe, recipe, recipe, recipe).length, 3);
  });

  it("asks to try again when there is no usable recipe", () => {
    assert.throws(() => parse(), /Inténtalo de nuevo/);
    assert.throws(() => parsePantryRecipes("Lo siento"), /Inténtalo de nuevo/);
    assert.throws(
      () => parsePantryRecipes('{"recipes":[{"title":"Cortada'),
      /Inténtalo de nuevo/,
    );
  });
});
