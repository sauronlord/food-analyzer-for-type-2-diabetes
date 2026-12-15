// COPY of js/analyze.js so the server grades products exactly like the app. Run scripts/sync_shared.sh after editing js/analyze.js.
// Turns a nutrition label (per 100 g or 100 ml) plus an ingredient list into a tier and plain reasons.
// Thresholds follow the UK front-of-pack traffic light bands (FSA) and common diabetes label advice.

export const SUGAR_WORDS = [
  "sugar", "cane sugar", "brown sugar", "invert sugar", "invert syrup", "sucrose", "glucose", "liquid glucose", "glucose syrup", "dextrose",
  "fructose", "high fructose corn syrup", "corn syrup", "maltodextrin", "maltose", "malt extract", "barley malt", "honey", "jaggery", "gur",
  "khandsari", "molasses", "treacle", "golden syrup", "date syrup", "maple syrup", "rice syrup", "agave", "fruit juice concentrate",
  "concentrated fruit juice", "lactose", "caramel", "sugar syrup", "palm sugar", "coconut sugar", "condensed milk", "milk solids sweetened",
];
const REFINED_WORDS = ["refined wheat flour", "maida", "wheat flour (maida)", "refined flour", "white flour", "corn starch", "cornflour", "tapioca starch", "potato starch", "modified starch", "rice flour", "semolina", "sooji", "suji", "sago", "sabudana"];
const FAT_WORDS = ["palm oil", "palmolein", "palm kernel oil", "hydrogenated", "partially hydrogenated", "vanaspati", "shortening", "interesterified", "margarine"];
const SWEETENER_WORDS = ["sucralose", "aspartame", "acesulfame", "stevia", "steviol", "sorbitol", "maltitol", "xylitol", "erythritol", "isomalt"];

const BANDS = {
  sugars: { solid: [5, 22.5], liquid: [2.5, 11.25] },
  fat: { solid: [3, 17.5], liquid: [1.5, 8.75] },
  satfat: { solid: [1.5, 5], liquid: [0.75, 2.5] },
  salt: { solid: [0.3, 1.5], liquid: [0.3, 0.75] },
};
export const light = (k, v, liquid) => {
  const b = BANDS[k]; if (!b || v == null || isNaN(v)) return "";
  const [lo, hi] = b[liquid ? "liquid" : "solid"]; return v <= lo ? "lo" : v > hi ? "hi" : "me";
};

function findWords(text, words) {
  const t = " " + text.toLowerCase().replace(/\s+/g, " ") + " ";
  const hit = [];
  for (const w of words.slice().sort((a, b) => b.length - a.length)) {
    if (t.includes(w) && !hit.some((h) => h.includes(w))) hit.push(w);
  }
  return hit;
}

export function scanIngredients(text = "") {
  const parts = text.toLowerCase().split(/[,;()\[\]]/).map((s) => s.trim()).filter(Boolean);
  const first3 = parts.slice(0, 3).join(" , ");
  return {
    sugars: findWords(text, SUGAR_WORDS).filter((w) => !(w === "sugar" && /sugar[- ]?free|no added sugar/i.test(text) && !/,\s*sugar/i.test(text))),
    refined: findWords(text, REFINED_WORDS),
    fats: findWords(text, FAT_WORDS),
    sweeteners: findWords(text, SWEETENER_WORDS),
    sugarEarly: findWords(first3, SUGAR_WORDS).length > 0,
    refinedFirst: (() => { const f = (text.toLowerCase().split(",")[0] || ""); return findWords(f, REFINED_WORDS).length > 0 || (/wheat flour/.test(f) && !/whole/.test(f)); })(),
  };
}

// Highlights ingredients in place. Returns safe HTML.
export function xray(text = "") {
  const e = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const all = [...SUGAR_WORDS.map((w) => [w, "s"]), ...REFINED_WORDS.map((w) => [w, "r"]), ...FAT_WORDS.map((w) => [w, "f"])].sort((a, b) => b[0].length - a[0].length);
  const re = new RegExp("(" + all.map(([w]) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
  const cls = Object.fromEntries(all);
  return text.split(re).map((p, i) => (i % 2 ? `<mark class="${cls[p.toLowerCase()] || "s"}">${e(p)}</mark>` : e(p))).join("");
}

/**
 * n: {carbs, sugars, fibre, protein, fat, satfat, salt} per 100 g/ml (numbers or null)
 * opts: {liquid, ingredients, nova, serving}
 */
export function analyze(n, opts = {}) {
  const liquid = !!opts.liquid;
  const v = (k) => (n[k] == null || n[k] === "" || isNaN(+n[k]) ? null : +n[k]);
  const sugars = v("sugars"), carbs = v("carbs"), fibre = v("fibre"), fat = v("fat"), sat = v("satfat"), salt = v("salt"), protein = v("protein");
  const ing = scanIngredients(opts.ingredients || "");
  const reasons = []; let tier = 1;
  const bump = (t, level, text) => { tier = Math.max(tier, t); reasons.push({ level, text }); };
  const known = [sugars, carbs, fibre, fat, sat, salt].some((x) => x != null);

  if (liquid) {
    if (sugars != null && sugars >= 5) bump(5, "bad", `Liquid sugar: ${fmt(sugars)} g sugar per 100 ml. A glass hits your blood like a spoonful of sugar would, only faster.`);
    else if (sugars != null && sugars > 2.5) bump(4, "bad", `Sweetened drink: ${fmt(sugars)} g sugar per 100 ml.`);
    else if (sugars != null) reasons.push({ level: "good", text: "Little or no sugar in this drink." });
  } else if (sugars != null) {
    if (sugars >= 40) bump(5, "bad", `Mostly sugar: ${fmt(sugars)} g in every 100 g.`);
    else if (sugars > 22.5) bump(4, "bad", `High sugar: ${fmt(sugars)} g per 100 g (high is above 22.5 g).`);
    else if (sugars >= 12.5) bump(3, "bad", `A lot of sugar: ${fmt(sugars)} g per 100 g.`);
    else if (sugars > 5) bump(2, "warn", `Some sugar: ${fmt(sugars)} g per 100 g.`);
    else reasons.push({ level: "good", text: `Low sugar: ${fmt(sugars)} g per 100 g.` });
  }

  if (!liquid && carbs != null) {
    const lowFibre = fibre == null || fibre < 3;
    if (carbs >= 55 && lowFibre && (ing.refinedFirst || (fat != null && fat >= 20))) bump(3, "bad", `Refined, fast carbs: ${fmt(carbs)} g carbs with ${fibre == null ? "no listed" : fmt(fibre) + " g"} fibre${ing.refinedFirst ? ", and refined flour is the main ingredient" : ""}.`);
    else if (carbs >= 55 && lowFibre) bump(2, "warn", `Carb heavy with little fibre: ${fmt(carbs)} g carbs per 100 g.`);
    else if (carbs >= 40 && fibre != null && fibre >= 6) reasons.push({ level: "good", text: `Carbs come with good fibre (${fmt(fibre)} g), so they digest slower.` });
  }
  if (!liquid && fat != null && carbs != null && fat >= 25 && carbs >= 40) bump(3, "bad", "Fried-snack profile: lots of fat on top of starch.");
  if (sat != null && light("satfat", sat, liquid) === "hi") bump(2, "warn", `High saturated fat (${fmt(sat)} g), which strains the heart. Diabetes already raises heart risk.`);
  if (salt != null && light("salt", salt, liquid) === "hi") bump(2, "warn", `High salt (${fmt(salt)} g per 100), which raises blood pressure.`);
  if (ing.sugarEarly) bump(3, "bad", "Sugar is one of the first three ingredients, so it is a main part of the product.");
  if (ing.sugars.length >= 3) reasons.push({ level: "warn", text: `${ing.sugars.length} different sugars in the list (${ing.sugars.slice(0, 4).join(", ")}). Makers split sugar so no single one looks big.` });
  else if (ing.sugars.length) reasons.push({ level: "warn", text: `Contains ${ing.sugars.join(", ")}.` });
  if (ing.fats.length) bump(2, "warn", `Contains ${ing.fats.join(", ")}: cheap fats linked to heart disease.`);
  if (ing.sweeteners.length) reasons.push({ level: "warn", text: `Sweetened with ${ing.sweeteners.join(", ")}. Little direct effect on sugar, but it keeps the sweet craving alive; sugar alcohols can upset the stomach.` });
  if (opts.nova === 4) bump(2, "warn", "Ultra-processed (NOVA group 4).");
  if (fibre != null && fibre >= 6) reasons.push({ level: "good", text: `High fibre: ${fmt(fibre)} g per 100 g.` });
  if (protein != null && protein >= 12 && !liquid) reasons.push({ level: "good", text: `Good protein: ${fmt(protein)} g per 100 g.` });

  const netCarbs = carbs != null ? Math.max(0, carbs - (fibre || 0)) : null;
  const serving = +opts.serving || null;
  const perServing = serving && carbs != null ? (carbs * serving) / 100 : null;
  const sugarServing = serving && sugars != null ? (sugars * serving) / 100 : null;
  const tsp = sugarServing != null ? sugarServing / 4 : null;

  if (!known && !ing.sugars.length && !ing.refined.length) return { tier: null, reasons: [{ level: "warn", text: "No nutrition numbers yet. Enter the values from the label, per 100 g or 100 ml." }] };
  if (tier === 1 && known) reasons.unshift({ level: "good", text: "Nothing on the label raises a red flag. Portions still count." });
  return { tier, reasons, netCarbs, perServing, sugarServing, tsp, ing, liquid };
}

const fmt = (x) => (Math.round(x * 10) / 10).toString();

// Map Open Food Facts categories to our swap groups (ids of tier-1 foods in data/foods.json)
export const CATEGORY_SWAPS = [
  [/biscuit|cookie|cracker|wafer/, ["B047", "P250", "P249", "P252"]],
  [/soda|soft-drink|cola|carbonated|energy-drink|iced-tea/, ["P144", "P092", "P152", "P146"]],
  [/juice|nectar|fruit-drink|fruit-based-beverage/, ["P164", "P165", "P166", "P144"]],
  [/milkshake|flavoured-milk|chocolate-drink|malt|cocoa/, ["P155", "B011", "P088"]],
  [/beverage|drink/, ["P144", "P092", "P134", "P152"]],
  [/chocolate|candy|confection|sweet|dessert|mithai/, ["P122", "P174", "B023", "P282"]],
  [/ice-cream|frozen-dessert/, ["B044", "P089", "P174"]],
  [/chip|crisp|namkeen|snack|puff|nacho|bhujia/, ["P250", "P249", "P251", "P252"]],
  [/noodle|pasta|instant/, ["P049", "B050", "P242"]],
  [/breakfast-cereal|cornflake|muesli|granola/, ["P016", "P046", "P242"]],
  [/bread|bun|cake|pastr|bakery|rusk/, ["P019", "P023", "B047", "P016"]],
  [/jam|spread|honey|syrup|sugar/, ["B035", "P128", "P174"]],
  [/sauce|ketchup|mayonnaise|dressing/, ["P277", "P276", "P281"]],
];
