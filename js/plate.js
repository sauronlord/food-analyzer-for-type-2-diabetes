import { TIERS, ROLES, badge, FOODS, byId, esc, $, $$, toast, store, logFoods, mealNow, thaliSVG } from "./core.js";

const PEN = { 1: 0, 2: 8, 3: 18, 4: 28, 5: 40 };
const PRESETS = {
  "Restaurant lunch": ["P022", "P094", "P226", "P090"],
  "South Indian breakfast": ["P030", "P276", "P135"],
  "Office snack break": ["P133", "P054"],
  "Home thali": ["P023", "P070", "P203", "P103", "P092"],
};
const ADD_VEG = ["P203", "P206", "P188", "P186", "P202", "P205"];
const ADD_PROTEIN = ["P070", "P068", "P095", "P214", "P073", "P209"];

export function scorePlate(items) {
  if (!items.length) return null;
  let s = 100; const notes = [];
  for (const f of items) s -= PEN[f.tier];
  const by = (r) => items.filter((f) => f.role === r);
  const veg = by("veg").length, pro = by("protein").length, carb = by("carb").length;
  if (!veg) { s -= 15; notes.push({ k: "veg", t: "No vegetables yet. They should fill half the plate." }); }
  if (!pro) { s -= 12; notes.push({ k: "protein", t: "No protein. Dal, paneer, egg, curd or chicken slow down the sugar from carbs." }); }
  if (carb > 2) { s -= 10; notes.push({ k: "carb", t: `${carb} carb items. Pick one, keep it to a quarter of the plate.` }); }
  if (by("drink").some((f) => f.tier >= 4)) notes.push({ k: "drink", t: "The drink alone can spike you more than the meal. Switch it to water, chaas or unsweetened tea." });
  if (by("sweet").length) notes.push({ k: "sweet", t: "If you have the sweet, eat it last and take a 15 minute walk after." });
  if (veg && pro && carb <= 1 && items.every((f) => f.tier === 1)) notes.push({ k: "good", t: "Well built. Eat the sabzi and dal first, roti or rice last." });
  return { score: Math.max(0, Math.min(100, Math.round(s))), notes };
}

function verdict(s) {
  if (s >= 80) return ["Balanced plate", "var(--t1)"];
  if (s >= 60) return ["Okay, could be better", "var(--t2)"];
  if (s >= 40) return ["Likely spike", "var(--t3)"];
  return ["Big spike ahead", "var(--t4)"];
}

export function renderPlate(el, ctx) {
  el.innerHTML = `
  <section class="page-h"><div class="wrap"><h1>Plate builder</h1><p>Add what you are about to eat. You get a score, what is missing, and one-tap swaps that improve it.</p></div></section>
  <section class="sec"><div class="wrap plate-grid">
    <div>
      <div class="plate-vis" id="pv"></div>
      <div id="sides" style="margin-top:10px"></div>
    </div>
    <div>
      <div class="search" style="margin:0 0 10px;max-width:none">
        <svg viewBox="0 0 24 24" style="top:13px"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
        <input id="pq" type="search" placeholder="Add a food: roti, dal, rice…" autocomplete="off" aria-label="Add a food to the plate" style="height:50px;box-shadow:none;border:1.5px solid var(--line);background:var(--card);color:var(--ink)">
        <div class="suggest" id="ps" role="listbox" hidden style="top:56px"></div>
      </div>
      <div class="row small"><span class="muted">Or start from:</span>${Object.keys(PRESETS).map((k) => `<button class="chip" data-preset="${esc(k)}">${esc(k)}</button>`).join("")}</div>
      <div id="score"></div>
      <div class="items" id="items"></div>
      <ul class="tips" id="notes"></ul>
      <div class="row" id="pact"></div>
    </div>
  </div></section>`;

  let plate = store.get("plate", []).filter((id) => byId.has(id));
  let prev = null;
  const save = () => store.set("plate", plate);
  const draw = () => {
    const items = plate.map((id) => byId.get(id));
    const r = scorePlate(items);
    const by = (k) => items.filter((f) => f.role === k);
    const names = (k) => by(k).map((f) => f.name);
    const short = (arr, d) => (arr.length ? (arr[0].length > 15 ? arr[0].slice(0, 14) + "…" : arr[0]) + (arr.length > 1 ? ` +${arr.length - 1}` : "") : d);
    $("#pv", el).innerHTML = thaliSVG({
      fill: items.length ? { veg: by("veg").length ? 1 : 0, protein: by("protein").length ? 1 : 0, carb: by("carb").length ? 1 : 0 } : {},
      labels: { veg: short(names("veg"), "Add vegetables"), protein: short(names("protein"), "Add protein"), carb: short(names("carb"), "Carbs go here") },
    });
    const sides = items.filter((f) => !["veg", "protein", "carb"].includes(f.role));
    $("#sides", el).innerHTML = sides.length ? `<p class="small muted" style="text-align:center">On the side: ${sides.map((f) => badge(f.tier, f.name)).join(" &nbsp; ")}</p>` : "";
    if (!r) {
      $("#score", el).innerHTML = `<p class="muted" style="margin-top:14px">Your plate is empty. Search above or start from a sample meal.</p>`;
    } else {
      const [label, color] = verdict(r.score);
      const C = 2 * Math.PI * 40;
      $("#score", el).innerHTML = `<div class="score"><svg class="ring" viewBox="0 0 100 100" style="--sc:${color}"><circle class="bgc" cx="50" cy="50" r="40"/><circle class="fg" cx="50" cy="50" r="40" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (prev ?? r.score) / 100)}"/><text x="50" y="50">${r.score}</text></svg><div><h2 style="margin:0">${label}</h2><p class="muted small" style="margin:0">Plate score out of 100, based on each food's tier and the balance of the plate.</p></div></div>`;
      requestAnimationFrame(() => { const fg = $(".fg", el); if (fg) fg.style.strokeDashoffset = C * (1 - r.score / 100); });
      prev = r.score;
    }
    $("#items", el).innerHTML = items.map((f, i) => {
      const sw = f.tier > 1 && f.swaps[0] ? byId.get(f.swaps[0]) : null;
      return `<div class="item"><i class="dot d${f.tier}"></i><span class="nm"><button data-food="${f.id}" style="all:unset;cursor:pointer;font-weight:500">${esc(f.name)}</button><br><span class="role">${esc(ROLES[f.role])}, ${esc(TIERS[f.tier].name.toLowerCase())}</span></span>
        ${sw ? `<button class="sw" data-swap="${i}" aria-label="Swap for ${esc(sw.name)}">Swap for ${esc(sw.name.length > 16 ? sw.name.slice(0, 15) + "…" : sw.name)}</button>` : ""}<button data-rm="${i}" aria-label="Remove ${esc(f.name)}">×</button></div>`;
    }).join("");
    const notes = r ? r.notes : [];
    $("#notes", el).innerHTML = notes.map((n) => {
      const add = n.k === "veg" ? ADD_VEG : n.k === "protein" ? ADD_PROTEIN : null;
      return `<li>${esc(n.t)}${add ? `<div class="row" style="margin-top:8px">${add.slice(0, 4).map((id) => `<button class="chip" data-add="${id}">+ ${esc(byId.get(id).name)}</button>`).join("")}</div>` : ""}</li>`;
    }).join("");
    $("#pact", el).innerHTML = items.length ? `<select class="sel" id="meal" aria-label="Meal">${["Breakfast", "Lunch", "Snack", "Dinner"].map((m) => `<option ${m === mealNow() ? "selected" : ""}>${m}</option>`).join("")}</select><button class="btn leaf" id="logit">Log this meal</button><button class="btn ghost" id="clear">Clear plate</button>` : "";
    if (items.length) {
      $("#logit", el).onclick = () => { logFoods([...plate], $("#meal", el).value); toast("Meal logged. See it in My log."); };
      $("#clear", el).onclick = () => { plate = []; prev = null; save(); draw(); };
    }
  };
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-rm],[data-swap],[data-add],[data-preset]"); if (!t) return;
    if (t.dataset.rm) plate.splice(+t.dataset.rm, 1);
    else if (t.dataset.swap) { const f = byId.get(plate[+t.dataset.swap]); const to = f.swaps[0]; plate[+t.dataset.swap] = to; toast(`Swapped ${f.name} for ${byId.get(to).name}`); plate = [...new Set(plate)]; }
    else if (t.dataset.add) { if (!plate.includes(t.dataset.add)) plate.push(t.dataset.add); }
    else if (t.dataset.preset) { plate = [...PRESETS[t.dataset.preset]]; prev = null; }
    save(); draw();
  });
  ctx.attachSuggest($("#pq", el), $("#ps", el), (f) => { if (!plate.includes(f.id)) plate.push(f.id); $("#pq", el).value = ""; save(); draw(); });
  draw();
}
