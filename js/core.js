// Shared data, storage and UI helpers.

export const TIERS = {
  1: { name: "OK in moderation", short: "OK", color: "var(--t1)", hex: "#1f9d55", what: "Fine for regular meals. Still watch portions: carbs count even when healthy." },
  2: { name: "Harmful", short: "Harmful", color: "var(--t2)", hex: "#d99a00", what: "Raises blood sugar or heart risk noticeably. Small portion, not daily, with protein and vegetables." },
  3: { name: "Avoid", short: "Avoid", color: "var(--t3)", hex: "#ef6a1c", what: "Refined, deep-fried or ultra-processed with no real benefit. Healthier swaps exist." },
  4: { name: "Very harmful", short: "Very harmful", color: "var(--t4)", hex: "#d62839", what: "Sugar-loaded sweets, desserts, bakery and sweetened daily drinks. A few bites on rare occasions at most." },
  5: { name: "Avoid at all costs", short: "Never", color: "var(--t5)", hex: "#7d0c22", what: "Liquid sugar and pure sugar. Fastest, largest spikes and no safe portion." },
};

export const ROLES = {
  veg: "Vegetables", protein: "Protein", carb: "Carbs", fruit: "Fruit", drink: "Drink", sweet: "Sweet", snack: "Snack", extra: "Extras",
};

export const TYPES = {
  grain: "Grains and breads", mixed: "Dishes and meals", beverage: "Drinks", sweet: "Sweets and mithai", condiment: "Oils, sauces, chutneys",
  vegetable: "Vegetables", snack: "Snacks", fruit: "Fruit", bakery: "Biscuits and bakery", pulse: "Dals and pulses", dairy: "Dairy",
  nuts: "Nuts and seeds", instant: "Instant and frozen", sweetener: "Sugar and sweeteners", nonveg: "Eggs, meat, fish", ice: "Ice cream", cereal: "Breakfast cereal",
};

// Portion guidance by plate role. General, not a prescription.
export const PORTIONS = {
  carb: "About a quarter of your plate: 1 to 2 rotis, or half to three-quarters of a cup of cooked rice or millet.",
  protein: "About a quarter of your plate: a katori of dal, a palm-sized piece of paneer, chicken or fish, or 2 eggs.",
  veg: "Fill half your plate. Non-starchy vegetables are the one thing you can add more of.",
  fruit: "One small whole fruit or a cupful of cut fruit, as a snack rather than right after a meal.",
  drink: "Unsweetened is the rule. Anything with sugar counts as a dessert.",
  sweet: "If at all: a few bites, right after a balanced meal, never on an empty stomach.",
  snack: "A small handful (about 30 g). Roasted beats fried.",
  extra: "Measured, about a teaspoon at a time. Oils and sauces add up fast.",
};

// Words people actually type, mapped to what the list calls them.
const ALIASES = {
  chai: "tea", chawal: "rice", bhat: "rice", roti: "roti", chapati: "roti", phulka: "roti", doodh: "milk", dahi: "curd", yogurt: "curd",
  "cold drink": "cola", coke: "cola", pepsi: "cola", soda: "soda", sharbat: "sharbat", mithai: "sweet", namkeen: "namkeen",
  aloo: "potato", bread: "bread", biscuit: "biscuit", cookies: "cookies", gur: "jaggery", shakkar: "sugar", cheeni: "sugar",
  anda: "egg", murgh: "chicken", machli: "fish", maggi: "noodles", noodles: "noodles", kela: "banana", aam: "mango", seb: "apple",
  amrood: "guava", papita: "papaya", makhane: "makhana", chana: "chana", choley: "chole", chhole: "chole", oats: "oats",
};

export const store = {
  get(k, d) { try { const v = localStorage.getItem("ts." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("ts." + k, JSON.stringify(v)); } catch { /* storage may be blocked */ } },
};

export let FOODS = [];
export const byId = new Map();

export async function loadFoods(onProgress) {
  const res = await fetch("data/foods.json");
  if (!res.ok) throw new Error("Could not load food list (" + res.status + ")");
  let text;
  if (res.body && res.body.getReader && onProgress) {
    const reader = res.body.getReader(); const chunks = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress(got); }
    text = new TextDecoder().decode(chunks.length === 1 ? chunks[0] : concat(chunks));
  } else text = await res.text();
  FOODS = JSON.parse(text);
  for (const f of FOODS) { f.key = norm(f.name + " " + f.type + " " + f.cuisine); byId.set(f.id, f); }
  return FOODS;
}
function concat(chunks) { const n = chunks.reduce((a, c) => a + c.length, 0); const o = new Uint8Array(n); let i = 0; for (const c of chunks) { o.set(c, i); i += c.length; } return o; }

export const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export function search(q, list = FOODS, limit = 0) {
  q = norm(q);
  if (!q) return list.slice();
  for (const [a, b] of Object.entries(ALIASES)) if (q === a || q.startsWith(a + " ") || q.endsWith(" " + a)) q = q.replace(a, b);
  const toks = q.split(" ");
  const out = [];
  for (const f of list) {
    const n = norm(f.name);
    let s = 0;
    if (n === q) s = 100;
    else if (n.startsWith(q)) s = 80;
    else if (n.includes(" " + q) || n.includes(q)) s = 60;
    else if (toks.every((t) => f.key.includes(t))) s = 40;
    else if (toks.length === 1 && q.length >= 4 && fuzzy(q, n)) s = 15;
    if (s) out.push([s - f.tier * 0.1, f]);
  }
  out.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name));
  const r = out.map((x) => x[1]);
  return limit ? r.slice(0, limit) : r;
}
// typo tolerance: any word within edit distance 1 (2 for long words)
function fuzzy(q, n) {
  return n.split(" ").some((w) => Math.abs(w.length - q.length) <= 2 && lev(q, w) <= (q.length > 6 ? 2 : 1));
}
function lev(a, b) {
  const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const mini = (t) => `<i class="mm m${t}" style="--mc:${TIERS[t].color}" aria-hidden="true"><b></b><b></b><b></b><b></b><b></b></i>`;
export const badge = (t, label) => `<span class="tb tb${t}">${mini(t)}${esc(label || TIERS[t].name)}</span>`;
export const darkText = (t) => t === 2 || t === 3;
export const meter = (t, c) => `<div class="meter m${t}" style="--mc:${c || TIERS[t].color}" role="img" aria-label="Severity ${t} of 5">${"<i></i>".repeat(5)}</div>`;

let toastT;
export function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400);
}

let lastFocus;
export function openSheet(html, onMount) {
  const s = $("#sheet"); lastFocus = document.activeElement;
  $("#sheet-body").innerHTML = html; s.hidden = false; document.body.style.overflow = "hidden";
  $(".sheet-card", s).scrollTop = 0;
  onMount && onMount($("#sheet-body"));
  setTimeout(() => $(".sheet-x", s).focus(), 30);
}
export function closeSheet() {
  const s = $("#sheet"); if (s.hidden) return;
  s.hidden = true; document.body.style.overflow = ""; lastFocus && lastFocus.focus && lastFocus.focus();
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied"); }
  catch { toast("Copy was blocked by the browser"); }
}

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// Daily log helpers shared by plate, detail sheet and log page
export function logFoods(ids, meal) {
  const log = store.get("log", []);
  log.push({ ts: Date.now(), meal: meal || mealNow(), ids });
  store.set("log", log.slice(-2000));
}
export function mealNow() {
  const h = new Date().getHours();
  return h < 11 ? "Breakfast" : h < 16 ? "Lunch" : h < 19 ? "Snack" : "Dinner";
}
export function favs() { return new Set(store.get("favs", [])); }
export function toggleFav(id) {
  const f = favs(); f.has(id) ? f.delete(id) : f.add(id); store.set("favs", [...f]); return f.has(id);
}
export function plateAdd(id) {
  const p = store.get("plate", []); if (!p.includes(id)) p.push(id); store.set("plate", p); return p;
}

// The drawn thali. items: {veg:[names], protein:[], carb:[], side:[names with tier]}
export function thaliSVG(opts = {}) {
  const lab = opts.labels || { veg: "Vegetables, half", protein: "Protein, a quarter", carb: "Carbs, a quarter" };
  const fill = opts.fill || {};
  const fv = fill.veg ?? 1, fp = fill.protein ?? 1, fc = fill.carb ?? 1;
  const leaf = (x, y, r, c) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.55}" transform="rotate(${(x * 7 + y * 3) % 180} ${x} ${y})" fill="${c}"/>`;
  let greens = "";
  const pts = [[150, 120, 22], [118, 170, 20], [168, 182, 24], [128, 232, 21], [176, 246, 19], [110, 285, 16], [160, 300, 18], [138, 205, 14], [190, 140, 14], [96, 228, 14]];
  const cols = ["#2fa86a", "#3fbf73", "#1f8a52", "#58c97f", "#e2412b", "#2fa86a", "#f08a2b", "#3fbf73", "#1f8a52", "#58c97f"];
  pts.forEach((p, i) => { greens += leaf(p[0], p[1], p[2], cols[i]); });
  return `<svg class="thali" viewBox="0 0 420 420" role="img" aria-label="A thali showing the plate method: half vegetables, a quarter protein, a quarter carbs">
  <defs><radialGradient id="steel" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#f4f6f7"/><stop offset=".7" stop-color="#cfd6da"/><stop offset="1" stop-color="#9aa5ab"/></radialGradient>
  <radialGradient id="steel2" cx="45%" cy="40%" r="70%"><stop offset="0" stop-color="#fbfcfc"/><stop offset="1" stop-color="#dfe5e8"/></radialGradient></defs>
  <circle cx="210" cy="210" r="200" fill="url(#steel)"/>
  <circle cx="210" cy="210" r="178" fill="url(#steel2)" stroke="#b8c1c6" stroke-width="2"/>
  <g class="food" opacity="${0.25 + 0.75 * fv}"><path d="M210 40 A170 170 0 0 0 210 380 Z" fill="#e4f3e9"/>${greens}</g>
  <g class="food" opacity="${0.25 + 0.75 * fp}"><path d="M214 40 A170 170 0 0 1 380 214 L214 214 Z" fill="#fff4d6"/>
    <circle cx="292" cy="128" r="56" fill="#c9cfd3"/><circle cx="292" cy="128" r="48" fill="#f3b33d"/><circle cx="280" cy="116" r="6" fill="#fff3" /><circle cx="300" cy="138" r="4" fill="#9a5b12" /><circle cx="286" cy="140" r="3" fill="#9a5b12"/><circle cx="306" cy="118" r="3" fill="#2fa86a"/></g>
  <g class="food" opacity="${0.25 + 0.75 * fc}"><path d="M214 218 L380 218 A170 170 0 0 1 214 380 Z" fill="#f6ead7"/>
    <ellipse cx="290" cy="290" rx="54" ry="50" fill="#d9a35a"/><ellipse cx="282" cy="296" rx="54" ry="50" fill="#e8b96f"/><circle cx="268" cy="282" r="5" fill="#a86a2a"/><circle cx="296" cy="306" r="4" fill="#a86a2a"/><circle cx="300" cy="276" r="3" fill="#a86a2a"/><circle cx="262" cy="312" r="3" fill="#a86a2a"/></g>
  <line x1="212" y1="40" x2="212" y2="380" stroke="#b8c1c6" stroke-width="3"/><line x1="212" y1="216" x2="382" y2="216" stroke="#b8c1c6" stroke-width="3"/>
  ${opts.noLabels ? "" : `<g font-family="Archivo,sans-serif" font-weight="700" font-size="15" text-anchor="middle">
    <rect x="68" y="322" width="150" height="30" rx="15" fill="#0E4D35"/><text x="143" y="342" fill="#fff">${esc(lab.veg)}</text>
    <rect x="226" y="186" width="140" height="28" rx="14" fill="#7a4a00"/><text x="296" y="205" fill="#fff">${esc(lab.protein)}</text>
    <rect x="226" y="346" width="140" height="28" rx="14" fill="#8a4b10"/><text x="296" y="365" fill="#fff">${esc(lab.carb)}</text></g>`}
</svg>`;
}
