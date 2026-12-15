// Sample data so the app can be tried without a camera, a network or an account.
// Sample barcodes start with 200, a range shops use for their own labels, so they never clash with real products.
// Everything sample is marked demo: true and is never synced.

const p = (code, name, liquid, qty, serving, n, ingredients, cats, nova) => ({
  code, product_name: name, brands: "Sample product", quantity: qty, serving_quantity: serving,
  nutrition_data_per: liquid ? "100ml" : "100g", nova_group: nova, categories_tags: cats, ingredients_text: ingredients,
  nutriments: { carbohydrates_100g: n[0], sugars_100g: n[1], fiber_100g: n[2], proteins_100g: n[3], fat_100g: n[4], "saturated-fat_100g": n[5], salt_100g: n[6] },
});

export const SAMPLE_PRODUCTS = {
  "2000000000015": p("2000000000015", "Chocolate cream biscuits", false, "120 g", 25, [70, 33, 1.5, 6, 20, 10, 0.6],
    "Refined wheat flour (maida), sugar, edible vegetable oil (palm), invert syrup, cocoa solids, milk solids, leavening agents, salt, emulsifier, artificial flavours", ["en:biscuits"], 4),
  "2000000000022": p("2000000000022", "Mango fruit drink", true, "600 ml", 200, [14, 13.5, 0, 0, 0, 0, 0.05],
    "Water, sugar, mango pulp (10%), acidity regulator, stabiliser, antioxidant, permitted colour, added flavours", ["en:beverages", "en:fruit-drinks"], 4),
  "2000000000039": p("2000000000039", "Plain rolled oats", false, "1 kg", 40, [66, 1, 10, 13, 7, 1.2, 0.01], "Rolled oats", ["en:cereals"], 1),
  "2000000000046": p("2000000000046", "Masala instant noodles", false, "70 g", 70, [60, 2, 2.5, 8, 17, 8, 2.9],
    "Refined wheat flour (maida), palm oil, wheat gluten, salt, mineral, tastemaker (spices, sugar, flavour enhancer 635, maltodextrin)", ["en:instant-noodles"], 4),
  "2000000000053": p("2000000000053", "Roasted chana, unsalted", false, "200 g", 30, [58, 3, 17, 22, 5, 0.7, 0.05], "Roasted Bengal gram", ["en:legumes", "en:snacks"], 1),
};

// One week that gets better day by day: chai and fried snacks early, swaps later, one sweet with a spike.
const DAYS = [
  [["Breakfast", ["P133", "P006"]], ["Snack", ["P233", "P133"]], ["Dinner", ["P002", "P072"]]],
  [["Breakfast", ["P133", "P025"]], ["Lunch", ["P229", "P092"]], ["Dinner", ["P094", "P023"]]],
  [["Breakfast", ["P153", "P032", "P081"]], ["Lunch", ["P002", "P068", "P104"]], ["Snack", ["P248"]], ["Dinner", ["P023", "P068"]]],
  [["Breakfast", ["P153", "P079"]], ["Lunch", ["P012", "P065", "P089"]], ["Dinner", ["P003", "P068", "P203"]]],
  [["Breakfast", ["P016", "P282"]], ["Snack", ["P073", "P092"]], ["Dinner", ["P023", "P209"]]],
  [["Breakfast", ["P153", "P242"]], ["Lunch", ["P013", "P095", "P089"]], ["Snack", ["P252"]], ["Dinner", ["P003", "P081", "P205"]]],
  [["Breakfast", ["P153", "P032", "P081"]], ["Lunch", ["P014", "P068", "P200"]]],
];
const HOURS = { Breakfast: 8, Lunch: 13, Snack: 17, Dinner: 20 };
const READS = [[168, 214], [162, 205], [158, 236], [146, 171], [139, 158], [131, 149], [127, 142]];

export function sampleWeek(now = Date.now()) {
  const log = [], reads = [];
  DAYS.forEach((meals, i) => {
    const day = new Date(now); day.setDate(day.getDate() - (6 - i)); day.setMinutes(0, 0, 0);
    const seen = {};
    for (const [meal, ids] of meals) {
      const d = new Date(day); d.setHours(HOURS[meal] + (seen[meal] ? 4 : 0), 0); seen[meal] = 1;
      if (d.getTime() <= now) log.push({ ts: d.getTime(), meal, ids, demo: true });
    }
    const f = new Date(day); f.setHours(7, 30);
    const a = new Date(day); a.setHours(15, 0);
    if (f.getTime() <= now) reads.push({ ts: f.getTime(), mg: READS[i][0], ctx: "Fasting", demo: true });
    if (a.getTime() <= now) reads.push({ ts: a.getTime(), mg: READS[i][1], ctx: "2 hours after meal", demo: true });
  });
  return { log, reads, favs: ["P079", "P073", "P012", "P092"] };
}
