// Turns Open Food Facts data or a stored row into one shape, and grades it.
import { analyze } from "./analyze.js";

export type Nutrients = { carbs: number | null; sugars: number | null; fibre: number | null; protein: number | null; fat: number | null; satfat: number | null; salt: number | null };

export type ProductRow = {
  barcode: string; name: string | null; brand: string | null; quantity: string | null; image_url: string | null;
  liquid: boolean; nutriments: Nutrients; ingredients: string | null; serving_g: number | null; nova_group: number | null;
  nutriscore: string | null; categories: string[]; tier: number | null; reasons: unknown[]; source: "off" | "user" | "admin"; verified: boolean;
};

const num = (v: unknown): number | null => (v === undefined || v === null || v === "" || isNaN(Number(v)) ? null : Number(v));

// deno-lint-ignore no-explicit-any
export function fromOpenFoodFacts(code: string, p: any): ProductRow {
  const n = p.nutriments ?? {};
  const cats: string[] = p.categories_tags ?? [];
  const catText = cats.join(" ");
  const liquid = /beverage|drink|juice|milk|water|soda/.test(catText) || p.nutrition_data_per === "100ml" || /\d\s*(ml|l)\b/i.test(p.quantity ?? "");
  const salt = num(n.salt_100g) ?? (num(n.sodium_100g) !== null ? num(n.sodium_100g)! * 2.5 : null);
  const row: ProductRow = {
    barcode: code,
    name: p.product_name_en || p.product_name || null,
    brand: p.brands || null,
    quantity: p.quantity || null,
    image_url: p.image_front_small_url || null,
    liquid,
    nutriments: { carbs: num(n.carbohydrates_100g), sugars: num(n.sugars_100g), fibre: num(n.fiber_100g), protein: num(n.proteins_100g), fat: num(n.fat_100g), satfat: num(n["saturated-fat_100g"]), salt },
    ingredients: p.ingredients_text_en || p.ingredients_text || null,
    serving_g: num(p.serving_quantity),
    nova_group: num(p.nova_group),
    nutriscore: p.nutriscore_grade || null,
    categories: cats.slice(0, 40),
    tier: null, reasons: [], source: "off", verified: false,
  };
  return grade(row);
}

export function grade(row: ProductRow): ProductRow {
  const a = analyze(row.nutriments, { liquid: row.liquid, ingredients: row.ingredients ?? "", nova: row.nova_group, serving: row.serving_g });
  return { ...row, tier: a.tier ?? null, reasons: a.reasons };
}

// The app already understands Open Food Facts' shape, so the API answers in it.
export function toAppShape(r: ProductRow) {
  const n = r.nutriments;
  return {
    code: r.barcode, product_name: r.name, brands: r.brand, quantity: r.quantity, image_front_small_url: r.image_url,
    nutriments: { carbohydrates_100g: n.carbs, sugars_100g: n.sugars, fiber_100g: n.fibre, proteins_100g: n.protein, fat_100g: n.fat, "saturated-fat_100g": n.satfat, salt_100g: n.salt },
    ingredients_text: r.ingredients, nova_group: r.nova_group, nutriscore_grade: r.nutriscore, categories_tags: r.categories,
    serving_quantity: r.serving_g, nutrition_data_per: r.liquid ? "100ml" : "100g",
    thali: { tier: r.tier, reasons: r.reasons, source: r.source, verified: r.verified },
  };
}
