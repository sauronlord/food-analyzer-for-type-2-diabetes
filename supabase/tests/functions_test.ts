// Unit tests for the edge functions' logic. No network, database or API key needed.
// Run: cd supabase/functions && deno task test
import { assertEquals, assert } from "jsr:@std/assert@1.0.13";
import { normalise, LABEL_SCHEMA, type LabelDraft } from "../functions/read-label/index.ts";
import { validate } from "../functions/submit-product/index.ts";
import { fetchOpenFoodFacts } from "../functions/product/index.ts";
import { fromOpenFoodFacts, toAppShape } from "../functions/_shared/product.ts";

const draft = (over: Partial<LabelDraft>): LabelDraft => ({
  readable: true, product_name: "Test", brand: null, basis: "per_100g", serving_size_g: null,
  nutrients: { carbs: 70, sugars: 30, fibre: 1, protein: 6, fat: 20, satfat: 10, salt: null, sodium_mg: 400 }, ingredients: null, notes: "", ...over,
});

Deno.test("label: sodium in mg becomes salt in g", () => {
  const n = normalise(draft({}));
  assertEquals(n.nutrients.salt, 1);
  assert(!("sodium_mg" in n.nutrients));
});

Deno.test("label: per-serving numbers are converted to per 100 g", () => {
  const n = normalise(draft({ basis: "per_serving", serving_size_g: 25, nutrients: { carbs: 17.5, sugars: 7.5, fibre: null, protein: 1.5, fat: 5, satfat: 2.5, salt: 0.15, sodium_mg: null } }));
  assertEquals(n.nutrients.carbs, 70);
  assertEquals(n.nutrients.sugars, 30);
  assertEquals(n.nutrients.fibre, null);
  assert(n.convertedFromServing);
});

Deno.test("label: drinks are flagged as liquid", () => {
  assert(normalise(draft({ basis: "per_100ml" })).liquid);
});

Deno.test("label schema: every object forbids extra keys and lists all keys as required", () => {
  const walk = (s: Record<string, unknown>) => {
    if (s.type === "object") {
      assertEquals(s.additionalProperties, false);
      assertEquals(new Set(s.required as string[]), new Set(Object.keys(s.properties as object)));
      Object.values(s.properties as Record<string, Record<string, unknown>>).forEach(walk);
    }
  };
  walk(LABEL_SCHEMA as unknown as Record<string, unknown>);
});

Deno.test("submit: rejects impossible labels", () => {
  assertEquals(validate({ barcode: "123", name: "x", nutriments: { sugars: 5 } }).ok, false);
  assertEquals(validate({ barcode: "8901234567890", name: "x", nutriments: { carbs: 10, sugars: 20 } }).ok, false);
  assertEquals(validate({ barcode: "8901234567890", name: "x", nutriments: { fat: 2, satfat: 9 } }).ok, false);
  assertEquals(validate({ barcode: "8901234567890", name: "x", nutriments: {} }).ok, false);
  assertEquals(validate({ barcode: "8901234567890", name: "x", nutriments: { sugars: 140 } }).ok, false);
});

Deno.test("submit: accepts a real label and keeps blanks as null", () => {
  const v = validate({ barcode: "8901234567890", name: "Glucose biscuit", nutriments: { carbs: "77", sugars: 25, fibre: "" } });
  assert(v.ok);
  if (v.ok) { assertEquals(v.nutriments.carbs, 77); assertEquals(v.nutriments.fibre, null); }
});

const OFF_BISCUIT = { status: 1, product: { product_name: "Glucose biscuits", brands: "Sample", quantity: "250 g", nutriments: { carbohydrates_100g: 77, sugars_100g: 25, fiber_100g: 1.2, proteins_100g: 7, fat_100g: 13, "saturated-fat_100g": 6.5, sodium_100g: 0.2 }, ingredients_text: "Wheat flour (maida), sugar, palm oil, invert sugar syrup", nova_group: 4, categories_tags: ["en:biscuits"], serving_quantity: 30 } };

Deno.test("product: Open Food Facts data is graded like the app grades it", () => {
  const row = fromOpenFoodFacts("8901234567890", OFF_BISCUIT.product);
  assertEquals(row.tier, 4);
  assertEquals(row.nutriments.salt, 0.5);
  assert(!row.liquid);
  const app = toAppShape(row);
  assertEquals(app.nutriments.sugars_100g, 25);
  assertEquals(app.thali.tier, 4);
});

Deno.test("product: falls back to the India database when the world one has no record", async () => {
  const hosts: string[] = [];
  const fake = (async (url: string) => {
    hosts.push(new URL(url).host);
    return url.includes("world.") ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(OFF_BISCUIT));
  }) as unknown as typeof fetch;
  const row = await fetchOpenFoodFacts("8901234567890", fake);
  assertEquals(hosts, ["world.openfoodfacts.org", "in.openfoodfacts.org"]);
  assertEquals(row?.name, "Glucose biscuits");
});

Deno.test("product: a drink with sugar is tier 5", () => {
  const row = fromOpenFoodFacts("8901234567891", { product_name: "Mango drink", quantity: "200 ml", nutriments: { carbohydrates_100g: 14, sugars_100g: 13.5 }, categories_tags: ["en:beverages"] });
  assert(row.liquid);
  assertEquals(row.tier, 5);
});

Deno.test("shared grading rules are an exact copy of the app's", async () => {
  const app = await Deno.readTextFile(new URL("../../js/analyze.js", import.meta.url));
  const server = await Deno.readTextFile(new URL("../functions/_shared/analyze.js", import.meta.url));
  assertEquals(server.split("\n").slice(1).join("\n"), app);
});
