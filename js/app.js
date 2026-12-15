import { TIERS, TYPES, ROLES, PORTIONS, FOODS, byId, loadFoods, search, esc, $, $$, badge, mini, darkText, meter, toast, openSheet, closeSheet, copyText, store, favs, toggleFav, plateAdd, logFoods, thaliSVG } from "./core.js";
import { renderScan, renderLabel, stopScan } from "./scanview.js";
import { renderPlate } from "./plate.js";
import { renderMe } from "./me.js";
import { completeSignIn } from "./cloud.js";

const view = $("#view");
const ico = {
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 9v6M10 9v6M13 9v6M17 9v6"/></svg>',
  plate: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/></svg>',
  label: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/></svg>',
  chart: '<svg viewBox="0 0 24 24"><path d="M5 20V10M10 20V4M15 20v-7M20 20V8"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M7 7h12l-3-3M17 17H5l3 3"/></svg>',
};

// ---------- router ----------
const routes = { home: renderHome, foods: renderFoods, scan: renderScan, label: renderLabel, plate: renderPlate, learn: renderLearn, me: renderMe };
let current = "";
function route() {
  const h = (location.hash || "#home").slice(1);
  if (h.startsWith("food-")) {
    const f = byId.get(h.slice(5).toUpperCase());
    if (!current) show("home");
    if (f) showFood(f, true);
    return;
  }
  closeSheet();
  show(routes[h] ? h : "home");
}
function show(name) {
  if (current === "scan" && name !== "scan") stopScan();
  current = name;
  $$(".topnav a, .tabbar a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + name));
  view.innerHTML = "";
  routes[name](view, ctx);
  window.scrollTo(0, 0);
  const h1 = view.querySelector("h1"); document.title = (name === "home" ? "" : (h1 ? h1.textContent + " | " : "")) + "Thali Sense";
}
const ctx = { showFood, foodCard, go: (h) => { location.hash = h; } };

// ---------- shared pieces ----------
function foodCard(f) {
  const s = f.swaps && f.swaps[0] && byId.get(f.swaps[0]);
  return `<button class="fcard" data-food="${f.id}">
    <span class="top-l"><h3>${esc(f.name)}</h3>${f.best ? '<span class="best">Best choice</span>' : ""}</span>
    ${badge(f.tier)}
    <p class="why">${esc(f.why)}</p>
    ${s ? `<p class="try">Instead: <b>${esc(s.name)}</b></p>` : ""}
  </button>`;
}
const SWAP_ICO = '<svg class="swapicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h14l-4-4M20 15H6l4 4"/></svg>';
document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-food]");
  if (c) { e.preventDefault(); const f = byId.get(c.dataset.food); if (f) showFood(f); return; }
  if (e.target.closest("[data-close]")) { closeSheet(); if (location.hash.startsWith("#food-")) history.replaceState(null, "", "#" + (current || "home")); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#sheet").hidden) { closeSheet(); if (location.hash.startsWith("#food-")) history.replaceState(null, "", "#" + (current || "home")); } });

function showFood(f, fromHash) {
  if (!fromHash) history.replaceState(null, "", "#food-" + f.id.toLowerCase());
  const swaps = (f.swaps || []).map((id) => byId.get(id)).filter(Boolean);
  const similar = FOODS.filter((x) => x.type === f.type && x.id !== f.id && x.tier === 1 && !f.swaps.includes(x.id)).slice(0, 6);
  const isFav = favs().has(f.id);
  const tier = TIERS[f.tier];
  openSheet(`
    <div class="det-head">
      <span class="tb tb${f.tier}">${esc(tier.name)}, ${f.tier} of 5</span>
      <h2 id="sheet-title" style="margin-top:10px">${esc(f.name)}</h2>
      ${meter(f.tier)}
      <p class="lede"><b>${esc(f.why)}.</b> ${esc(f.todo)}.</p>
      <p class="muted small">${esc(TYPES[f.type] || f.type)}, ${esc(f.cuisine)}${f.best ? ". One of the best choices." : ""}</p>
    </div>
    ${swaps.length || f.swapText ? `<h3>${f.tier === 1 ? "Also good" : "Healthier swaps"}</h3>
      ${f.swapText ? `<p class="muted">${esc(f.swapText)}</p>` : ""}
      <div class="swaplist">${swaps.map((s) => `<button data-food="${s.id}"><i class="dot d${s.tier}"></i><span><b>${esc(s.name)}</b><br><span class="small muted">${esc(s.why)}</span></span></button>`).join("")}</div>` : ""}
    <div class="kv">
      <div><h4>Why</h4><p>${esc(f.why)}</p></div>
      <div><h4>What to do</h4><p>${esc(f.todo)}</p></div>
      <div><h4>Portion</h4><p>${esc(PORTIONS[f.role] || "")}</p></div>
      <div><h4>What this tier means</h4><p>${esc(tier.what)}</p></div>
    </div>
    ${f.tier === 1 && similar.length ? `<h3 style="margin-top:18px">More good ${esc((TYPES[f.type] || "").toLowerCase())}</h3><div class="swaplist">${similar.map((s) => `<button data-food="${s.id}"><i class="dot d1"></i><b>${esc(s.name)}</b></button>`).join("")}</div>` : ""}
    <div class="actions">
      <button class="btn leaf" id="d-plate">${ico.plate}Add to my plate</button>
      <button class="btn" id="d-log">Log as eaten</button>
      <button class="btn" id="d-fav" aria-pressed="${isFav}">${isFav ? "★ Saved" : "☆ Save"}</button>
      <button class="btn ghost" id="d-copy">Copy</button>
    </div>`, (b) => {
    $("#d-plate", b).onclick = () => { plateAdd(f.id); toast(`${f.name} added to your plate`); };
    $("#d-log", b).onclick = () => { logFoods([f.id]); toast("Logged for today"); };
    $("#d-fav", b).onclick = (e) => { const on = toggleFav(f.id); e.currentTarget.textContent = on ? "★ Saved" : "☆ Save"; e.currentTarget.setAttribute("aria-pressed", on); };
    $("#d-copy", b).onclick = () => copyText(`${f.name}: ${tier.name} (${f.tier}/5). ${f.why}. ${f.todo}.${swaps.length ? " Swap for: " + swaps.map((s) => s.name).join(", ") + "." : ""}`);
  });
}

function attachSuggest(input, box, onPick) {
  let act = -1, res = [];
  const draw = () => {
    const q = input.value.trim();
    res = q ? search(q, FOODS, 7) : [];
    act = -1;
    box.hidden = !res.length && !q;
    box.innerHTML = res.length ? res.map((f, i) => `<button type="button" data-i="${i}" role="option"><i class="dot d${f.tier}"></i><span>${esc(f.name)}</span><span class="small muted">${esc(TIERS[f.tier].short)}</span></button>`).join("")
      : q ? `<button type="button" disabled><span></span><span class="muted">No match yet. Try a simpler word, or scan the pack.</span></button>` : "";
  };
  input.addEventListener("input", draw);
  input.addEventListener("focus", draw);
  input.addEventListener("keydown", (e) => {
    const bs = $$("button[data-i]", box);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); act = (act + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length; bs.forEach((b, i) => b.classList.toggle("act", i === act)); }
    else if (e.key === "Enter") { e.preventDefault(); const f = res[act >= 0 ? act : 0]; if (f) { onPick(f); box.hidden = true; } }
    else if (e.key === "Escape") box.hidden = true;
  });
  box.addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (b) { e.stopPropagation(); onPick(res[+b.dataset.i]); box.hidden = true; } });
  document.addEventListener("click", (e) => { if (!box.contains(e.target) && e.target !== input) box.hidden = true; });
}
ctx.attachSuggest = attachSuggest;

// ---------- home ----------
const CRAVINGS = [["P133", "P134"], ["P107", "P164"], ["P001", "P003"], ["P233", "P056"], ["P145", "P144"], ["P254", "P250"], ["P022", "P023"], ["P090", "P091"], ["P245", "P249"], ["P100", "B044"], ["P224", "P209"], ["P006", "P242"]];

function renderHome(el) {
  const counts = [1, 2, 3, 4, 5].map((t) => FOODS.filter((f) => f.tier === t).length);
  const max = Math.max(...counts);
  el.innerHTML = `
  <section class="hero"><div class="wrap hero-in">
    <div>
      <h1>Can I eat this?</h1>
      <p class="lead">${FOODS.length} everyday Indian foods, checked for type 2 diabetes, each with something better to eat instead.</p>
      <div class="search" role="combobox" aria-expanded="false" aria-haspopup="listbox">
        ${ico.search}
        <input id="hq" type="search" placeholder="Try chai, poha, jalebi, biscuits…" autocomplete="off" aria-label="Search a food">
        <div class="suggest" id="hs" role="listbox" hidden></div>
      </div>
      <div class="quick">${["Chai", "White rice", "Jalebi", "Samosa", "Mango", "Biscuits", "Poha", "Cola"].map((q) => `<button data-q="${q}">${q}</button>`).join("")}</div>
      <div class="row">
        <a class="btn pri" href="#scan">${ico.scan}Scan a pack</a>
        <a class="btn light" href="#plate">${ico.plate}Check a meal</a>
      </div>
    </div>
    <div class="hero-pic">${thaliSVG()}</div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>Swap of the day</h2><p>The quickest win is not giving food up. It is swapping it.</p></div><button class="btn sm" id="shuffle">Show another</button></div>
    <div class="big-swap" id="bigswap"></div>
  </div></section>

  <section class="sec alt"><div class="wrap">
    <div class="sec-h"><div><h2>Five steps, from fine to never</h2><p>Every food sits on one ladder. The bars show how many foods are on each step. Tap one to see them.</p></div></div>
    <div class="ladder">${[1, 2, 3, 4, 5].map((t, i) => `<button data-tier="${t}"><span class="lab">${mini(t)}<span><b>${esc(TIERS[t].name)}</b><small>${esc(TIERS[t].what.split(".")[0])}.</small></span></span><span class="bar${darkText(t) ? " lt" : ""}" style="width:${Math.max(10, (counts[i] / max) * 100)}%;background:${TIERS[t].color}">${counts[i]} foods</span></button>`).join("")}</div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="sec-h"><div><h2>Common cravings and what to have instead</h2><p>Tap any food for the reason.</p></div><a class="btn sm" href="#foods">See all foods</a></div>
    <div class="menu">${CRAVINGS.map(([a, b]) => { const x = byId.get(a), y = byId.get(b); return x && y ? `<div class="menu-row"><button data-food="${x.id}"><b>${esc(x.name)}</b>${badge(x.tier)}</button>${SWAP_ICO}<button data-food="${y.id}"><b>${esc(y.name)}</b>${badge(y.tier)}</button></div>` : ""; }).join("")}</div>
  </div></section>

  <section class="sec"><div class="wrap">
    <h2>More ways to check</h2>
    <nav class="tools" aria-label="Tools">
      <a class="hot" href="#scan">${ico.scan}<h3>Scan a pack</h3><p>Barcodes and QR codes, on iPhone and Android.</p></a>
      <a href="#plate">${ico.plate}<h3>Check a whole meal</h3><p>Score your plate and swap items in one tap.</p></a>
      <a href="#label">${ico.label}<h3>Check a label</h3><p>Type the numbers off a pack and spot hidden sugar.</p></a>
      <a href="#learn">${ico.book}<h3>Learn the basics</h3><p>The plate method, names for sugar, what to do if sugar drops.</p></a>
    </nav>
  </div></section>`;

  attachSuggest($("#hq", el), $("#hs", el), (f) => showFood(f));
  $$(".quick button", el).forEach((b) => (b.onclick = () => { const r = search(b.dataset.q, FOODS, 1)[0]; if (r) showFood(r); }));
  $$(".ladder button", el).forEach((b) => (b.onclick = () => { store.set("ftiers", [+b.dataset.tier]); location.hash = "foods"; }));

  const pairs = FOODS.filter((f) => f.tier >= 3 && f.swaps.length);
  let i = (new Date().getDate() * 7) % pairs.length;
  const drawSwap = () => {
    const a = pairs[i % pairs.length], b = byId.get(a.swaps[0]);
    $("#bigswap", el).innerHTML = `<button class="from" data-food="${a.id}">${badge(a.tier)}<strong>${esc(a.name)}</strong><span class="small">${esc(a.why)}</span></button>${SWAP_ICO}<button class="to" data-food="${b.id}">${badge(b.tier)}<strong>${esc(b.name)}</strong><span class="small">${esc(b.why)}</span></button>`;
  };
  drawSwap();
  $("#shuffle", el).onclick = () => { i += 1 + Math.floor(Math.random() * 9); drawSwap(); };
}

// ---------- foods ----------
function renderFoods(el) {
  const st = { q: store.get("fq", ""), tiers: new Set(store.get("ftiers", [])), type: store.get("ftype", ""), best: false, favOnly: false, sort: store.get("fsort", "az") };
  el.innerHTML = `
  <section class="page-h"><div class="wrap"><h1>Food guide</h1><p>${FOODS.length} foods, each with a reason, what to do and a healthier swap.</p></div></section>
  <div class="toolbar"><div class="wrap">
    <div class="fsearch">${ico.search}<input id="fq" type="search" placeholder="Search foods, e.g. dosa, lassi, maggi" autocomplete="off" aria-label="Search foods" value="${esc(st.q)}"></div>
    <div class="filters" role="group" aria-label="Filters">
      ${[1, 2, 3, 4, 5].map((t) => `<button class="chip" data-t="${t}" aria-pressed="false">${mini(t)}${esc(TIERS[t].name)}</button>`).join("")}
      <button class="chip" id="fbest" aria-pressed="false">Best choices</button>
      <button class="chip" id="ffav" aria-pressed="false">★ Saved</button>
      <select class="sel" id="ftype" aria-label="Food type"><option value="">All types</option>${Object.entries(TYPES).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select>
      <select class="sel" id="fsort" aria-label="Sort"><option value="az">A to Z</option><option value="safe">Safest first</option><option value="worst">Worst first</option></select>
    </div>
  </div></div>
  <section class="sec" style="padding-top:18px"><div class="wrap"><p class="muted small" id="fcount" aria-live="polite"></p><div class="flist" id="flist"></div></div></section>`;
  $("#ftype", el).value = st.type; $("#fsort", el).value = st.sort;
  const draw = () => {
    let list = search(st.q);
    if (st.tiers.size) list = list.filter((f) => st.tiers.has(f.tier));
    if (st.type) list = list.filter((f) => f.type === st.type);
    if (st.best) list = list.filter((f) => f.best);
    if (st.favOnly) { const fv = favs(); list = list.filter((f) => fv.has(f.id)); }
    if (!st.q || st.sort !== "az") {
      if (st.sort === "safe") list.sort((a, b) => a.tier - b.tier || b.best - a.best || a.name.localeCompare(b.name));
      else if (st.sort === "worst") list.sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name));
      else if (!st.q) list.sort((a, b) => a.name.localeCompare(b.name));
    }
    $$(".chip[data-t]", el).forEach((c) => { const on = st.tiers.has(+c.dataset.t); c.classList.toggle("on", on); c.setAttribute("aria-pressed", on); });
    $("#fbest", el).classList.toggle("on", st.best); $("#ffav", el).classList.toggle("on", st.favOnly);
    $("#fcount", el).textContent = `${list.length} of ${FOODS.length} foods`;
    $("#flist", el).innerHTML = list.length ? list.map(foodCard).join("") : `<div class="empty"><p>Nothing matches.</p><p>Packed food? <a href="#scan">Scan it</a> or <a href="#label">check its label</a>.</p></div>`;
    store.set("fq", st.q); store.set("ftiers", [...st.tiers]); store.set("ftype", st.type); store.set("fsort", st.sort);
  };
  let t; $("#fq", el).addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; draw(); }, 80); });
  $$(".chip[data-t]", el).forEach((c) => (c.onclick = () => { const v = +c.dataset.t; st.tiers.has(v) ? st.tiers.delete(v) : st.tiers.add(v); draw(); }));
  $("#fbest", el).onclick = () => { st.best = !st.best; draw(); };
  $("#ffav", el).onclick = () => { st.favOnly = !st.favOnly; draw(); };
  $("#ftype", el).onchange = (e) => { st.type = e.target.value; draw(); };
  $("#fsort", el).onchange = (e) => { st.sort = e.target.value; draw(); };
  draw();
}

// ---------- learn ----------
function renderLearn(el) {
  const sugars = ["Sugar", "Cane sugar", "Brown sugar", "Jaggery (gur)", "Khandsari", "Honey", "Glucose", "Liquid glucose", "Glucose syrup", "Dextrose", "Fructose", "Sucrose", "Maltose", "Maltodextrin", "Malt extract", "Barley malt", "Corn syrup", "High fructose corn syrup", "Invert sugar", "Invert syrup", "Molasses", "Treacle", "Golden syrup", "Date syrup", "Maple syrup", "Rice syrup", "Agave", "Fruit juice concentrate", "Lactose (added)", "Caramel", "Palm sugar", "Coconut sugar", "Condensed milk", "Sugar syrup", "Dehydrated cane juice", "Mishri", "Bura", "Gud powder"];
  el.innerHTML = `
  <section class="page-h"><div class="wrap"><h1>Learn the basics</h1><p>Short, practical things that move your numbers the most, written for Indian kitchens.</p></div></section>
  <section class="sec"><div class="wrap two">
    <div><h2>The plate method</h2><p>Use a normal 9 inch (23 cm) plate. Fill half with non-starchy vegetables, a quarter with protein such as dal, paneer, egg, chicken or fish, and a quarter with carbs such as roti, rice or millets. Water or unsweetened chaas on the side.</p>
      <p>The order matters too: eat the vegetables and protein first and the carbs last. It can noticeably soften the spike after a meal.</p><a class="btn leaf" href="#plate">Build my plate</a></div>
    <div style="max-width:420px;margin-inline:auto;width:100%">${thaliSVG()}</div>
  </div></section>
  <section class="sec alt"><div class="wrap">
    <h2>Ten habits that help most</h2>
    <div class="habits">
      ${[
        ["Make chai and coffee without sugar.", "Two cups a day with two spoons each is about 20 g of sugar, every day. Cut it in half for a week, then to zero."],
        ["Never drink sugar.", "Juice, cola, sharbat, sweet lassi and sugarcane juice hit faster than any food. Whole fruit instead of juice."],
        ["Swap maida for whole grains.", "Atta, jowar, bajra, ragi, brown or red rice. Same meal, slower sugar."],
        ["Pair every carb with protein.", "Roti with dal, idli with sambar, poha with peanuts and sprouts. Protein and fibre slow the rise."],
        ["Vegetables first, carbs last.", "Start the meal with salad or sabzi and finish with roti or rice."],
        ["Walk 10 to 15 minutes after meals.", "Working muscles pull sugar out of the blood. After dinner matters most."],
        ["Roasted, not fried.", "Makhana, roasted chana and peanuts in place of namkeen, chips and pakoras."],
        ["Read labels per 100 g.", "Over 22.5 g sugar per 100 g is high. Sugar in the first three ingredients means it is a main ingredient."],
        ["Watch fasting foods.", "Sabudana, potato and singhara are fast carbs even on vrat days. Add curd, peanuts or paneer."],
        ["Keep festivals small.", "One piece of mithai after a full meal, not on an empty stomach, and take a walk after."],
      ].map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join("")}
    </div>
  </div></section>
  <section class="sec"><div class="wrap">
    <h2>${sugars.length} names sugar hides behind</h2><p class="muted">If any of these is in the first three ingredients, treat the product as a sweet.</p>
    <div class="sugarnames">${sugars.map((s) => `<span>${esc(s)}</span>`).join("")}</div>
  </div></section>
  <section class="sec alt"><div class="wrap two">
    <div><h2>Reading a label in 30 seconds</h2><ol class="steps">
      <li><span><b>Find the per 100 g column.</b>Serving sizes are chosen by the maker and are often tiny.</span></li>
      <li><span><b>Sugars: 5 g or less is low, above 22.5 g is high.</b>For drinks, above 2.5 g per 100 ml is already sweetened.</span></li>
      <li><span><b>Fibre: 3 g or more is good, 6 g is great.</b>Fibre slows sugar down.</span></li>
      <li><span><b>Scan the first three ingredients.</b>Maida or sugar there means it is mostly that.</span></li>
    </ol><a class="btn" href="#label">Open the label checker</a></div>
    <div><h2>If sugar drops low</h2>
      <div class="alert red"><p><b>Below 70 mg/dL (3.9 mmol/L), or shaky, sweaty, confused:</b> this is the one time you need fast sugar.</p>
      <p><b>The rule of 15.</b> Take 15 g of fast sugar: half a glass (150 ml) of juice or regular cola, 3 to 4 glucose tablets, or 1 tablespoon of sugar or honey. Wait 15 minutes and check again. Repeat if still low. Then eat a small snack with protein.</p>
      <p style="margin:0">If the person is drowsy, cannot swallow or is unconscious, do not give food or drink. Call emergency services (112 in India).</p></div>
      <p class="muted small">Low sugar is more likely with insulin or sulfonylureas such as glimepiride or gliclazide. Ask your doctor what applies to you.</p></div>
  </div></section>`;
}

// ---------- boot ----------
(async function boot() {
  try {
    await loadFoods((n) => { const l = $(".loading"); if (l) l.textContent = `Loading the food guide… ${Math.round(n / 1024)} KB`; });
  } catch (e) {
    view.innerHTML = `<div class="wrap sec"><h2>Could not load the food list</h2><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`;
    return;
  }
  await completeSignIn().catch(() => {});
  window.addEventListener("hashchange", route);
  route();
  if ("serviceWorker" in navigator && window.isSecureContext && location.protocol === "https:" && !/claude|anthropic/.test(location.hostname)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
