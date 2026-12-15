import { TIERS, FOODS, byId, search, esc, $, $$, badge, meter, toast, store, copyText } from "./core.js";
import { Scanner, decodeImageFile, lookupProduct, cameraSupport } from "./scanner.js";
import { cloudOn, lookupViaCloud, readLabelPhotos, submitProduct, currentUser } from "./cloud.js";
import { analyze, xray, light, CATEGORY_SWAPS } from "./analyze.js";
import { SAMPLE_PRODUCTS } from "./samples.js";

let scanner;
export function stopScan() { if (scanner) scanner.stop(); }

const camIco = '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 9v6M10 9v6M13 9v6M17 9v6"/></svg>';

export function renderScan(el) {
  const why = cameraSupport();
  el.innerHTML = `
  <section class="page-h"><div class="wrap"><h1>Scan a pack</h1><p>Barcodes on packed food (EAN and UPC) and QR codes. Works in Safari on iPhone and Chrome on Android.</p></div></section>
  <section class="sec"><div class="wrap scan-grid">
    <div>
      <div class="viewfinder" id="vf">
        <video id="vid" playsinline muted autoplay hidden></video>
        <div class="frame" hidden></div><div class="laser" hidden></div>
        <div class="idle" id="idle">${camIco}
          <p><b>Tap start, then hold the barcode inside the frame.</b></p>
          <p class="small" style="opacity:.8">Your phone will ask for camera permission. Nothing is recorded or uploaded.</p>
          <button class="btn pri" id="start">Start camera</button>
        </div>
        <div class="vf-tools" hidden id="tools">
          <button id="torch" aria-label="Torch" hidden><svg viewBox="0 0 24 24"><path d="M9 2h6l-1 7h3l-7 13 1-9H7z"/></svg></button>
          <button id="flipcam" aria-label="Switch camera" hidden><svg viewBox="0 0 24 24"><path d="M4 7h3l2-2h6l2 2h3v12H4z"/><path d="M9 13a3 3 0 0 0 5.5 1.5M15 12a3 3 0 0 0-5.5-1.5"/></svg></button>
          <button id="stop" aria-label="Stop camera"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>
      </div>
      <p class="status" id="st" aria-live="polite">${why ? esc(why) : ""}</p>
      <div class="or">or</div>
      <div class="row">
        <label class="btn leaf" for="photo">Take or pick a photo</label>
        <input type="file" id="photo" accept="image/*" capture="environment" class="visually-hidden">
      </div>
      <form class="field" id="manual" style="margin-top:16px">
        <label for="code">Type the number under the barcode</label>
        <div class="inline"><input class="inp" id="code" inputmode="numeric" pattern="[0-9]*" placeholder="e.g. 8901063010031" autocomplete="off"><button class="btn">Check</button></div>
      </form>
      <div class="field samples"><span class="lab">No pack to hand? Open a sample product</span>
        <div class="row">${Object.values(SAMPLE_PRODUCTS).map((x) => `<button type="button" class="chip" data-sp="${x.code}">${esc(x.product_name)}</button>`).join("")}</div></div>
    </div>
    <div>
      <div id="result"></div>
      <div id="recent"></div>
    </div>
  </div></section>`;

  const vid = $("#vid", el), st = $("#st", el), res = $("#result", el);
  const setSt = (m, err) => { st.textContent = m; st.classList.toggle("err", !!err); };
  const live = (on) => { vid.hidden = !on; $(".frame", el).hidden = !on; $(".laser", el).hidden = !on; $("#tools", el).hidden = !on; $("#idle", el).hidden = on; };
  let cams = [], camIdx = 0, torchOn = false;

  scanner = new Scanner(vid, (hit) => { live(false); setSt(`Found ${hit.format ? hit.format.replace(/_/g, "-").toUpperCase() + " " : ""}code`); handleCode(hit.text, res); }, setSt);

  const start = async (deviceId) => {
    try {
      setSt("Starting camera…"); live(true);
      await scanner.start(deviceId);
      $("#torch", el).hidden = !scanner.torchSupported;
      cams = await scanner.cameras(); $("#flipcam", el).hidden = cams.length < 2;
    } catch (e) { live(false); setSt(e.message, true); }
  };
  $("#start", el).onclick = () => start();
  $("#stop", el).onclick = () => { scanner.stop(); live(false); setSt(""); };
  $("#torch", el).onclick = async () => { torchOn = !torchOn; if (!(await scanner.torch(torchOn))) toast("Torch not available"); };
  $("#flipcam", el).onclick = () => { camIdx = (camIdx + 1) % cams.length; start(cams[camIdx].deviceId); };
  $("#photo", el).onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    setSt("Reading the photo…");
    try {
      const hit = await decodeImageFile(f);
      if (hit) { setSt("Found a code in the photo"); handleCode(hit.text, res); }
      else setSt("No barcode found. Fill the frame with the barcode, keep it sharp and well lit, and try again.", true);
    } catch (err) { setSt(err.message, true); }
  };
  $("#manual", el).onsubmit = (e) => { e.preventDefault(); const c = $("#code", el).value.replace(/\D/g, ""); if (c.length < 8) { setSt("Barcodes are 8 to 14 digits long.", true); return; } handleCode(c, res); };
  $$("[data-sp]", el).forEach((b) => (b.onclick = () => { $("#code", el).value = b.dataset.sp; handleCode(b.dataset.sp, res); }));
  drawRecent(el);
}

function drawRecent(el) {
  const r = store.get("scans", []);
  $("#recent", el).innerHTML = r.length ? `<h3 style="margin-top:22px">Recent scans</h3><div class="items">${r.slice(0, 8).map((s) => `<div class="item"><i class="dot ${s.tier ? "d" + s.tier : ""}" style="${s.tier ? "" : "background:var(--line)"}"></i><span class="nm">${esc(s.name || s.code)}</span><button data-code="${esc(s.code)}">Open</button></div>`).join("")}</div>` : `<div class="card" style="background:var(--bg2);border:0"><h3>What you get</h3><ul class="reasons"><li class="good">A verdict on the same five-step scale as the food guide</li><li class="good">Sugar, carbs, fibre, fat and salt with traffic lights</li><li class="good">Hidden sugars and refined flour highlighted in the ingredients</li><li class="good">Healthier swaps you can buy instead</li></ul></div>`;
  $$("[data-code]", el).forEach((b) => (b.onclick = () => handleCode(b.dataset.code, $("#result", el))));
}

function remember(code, name, tier) {
  const r = store.get("scans", []).filter((s) => s.code !== code);
  r.unshift({ code, name, tier, ts: Date.now() }); store.set("scans", r.slice(0, 30));
}

async function handleCode(text, res) {
  text = String(text).trim();
  res.scrollIntoView({ behavior: "smooth", block: "start" });
  if (!/^\d{8,14}$/.test(text)) {
    // A QR code or other text: link or food name
    const isUrl = /^https?:\/\//i.test(text);
    const matches = isUrl ? [] : search(text, FOODS, 6);
    res.innerHTML = `<div class="card"><h3>QR code</h3><p style="overflow-wrap:anywhere">${esc(text)}</p>
      ${isUrl ? `<p><a class="btn leaf" href="${esc(text)}" target="_blank" rel="noopener noreferrer">Open link</a></p><p class="muted small">Check the address before opening. QR codes can point anywhere.</p>` : ""}
      ${matches.length ? `<h3>Matching foods</h3><div class="swaplist">${matches.map((f) => `<button data-food="${f.id}"><i class="dot d${f.tier}"></i><b>${esc(f.name)}</b></button>`).join("")}</div>` : ""}
      <button class="btn sm" id="cp" style="margin-top:12px">Copy text</button></div>`;
    $("#cp", res).onclick = () => copyText(text);
    return;
  }
  res.innerHTML = `<div class="card"><p>Looking up <b>${esc(text)}</b> in Open Food Facts…</p></div>`;
  let data;
  try { data = SAMPLE_PRODUCTS[text] ? { product: SAMPLE_PRODUCTS[text] } : cloudOn() ? await lookupViaCloud(text).catch(() => lookupProduct(text)) : await lookupProduct(text); }
  catch (e) {
    res.innerHTML = `<div class="card"><h3>Could not reach the product database</h3><p class="muted">${e.name === "AbortError" ? "It took too long." : "The network blocked the lookup."} You can still check it by typing the label numbers.</p><a class="btn leaf" href="#label" data-prefill="${esc(text)}">Check the label by hand</a></div>`;
    $("[data-prefill]", res).onclick = () => store.set("labelCode", text);
    remember(text, "", 0); return;
  }
  if (data.notFound) {
    res.innerHTML = `<div class="card"><h3>Not in the database yet</h3><p class="muted">Barcode ${esc(text)} is not in Open Food Facts. Many Indian brands are still missing. Type the label in, it takes a minute.</p>
      <div class="row"><a class="btn leaf" href="#label" id="tolabel">Check the label by hand</a><a class="btn" href="https://world.openfoodfacts.org/cgi/product.pl?type=add&code=${encodeURIComponent(text)}" target="_blank" rel="noopener">Add it to Open Food Facts</a></div></div>`;
    $("#tolabel", res).onclick = () => store.set("labelCode", text);
    remember(text, "", 0); return;
  }
  const p = data.product, n = p.nutriments || {};
  const cats = (p.categories_tags || []).join(" ");
  const liquid = /beverage|drink|juice|milk|water|soda/.test(cats) || p.nutrition_data_per === "100ml" || /\d\s*(ml|l)\b/i.test(p.quantity || "");
  const nums = { carbs: n.carbohydrates_100g, sugars: n.sugars_100g, fibre: n.fiber_100g, protein: n.proteins_100g, fat: n.fat_100g, satfat: n["saturated-fat_100g"], salt: n.salt_100g ?? (n.sodium_100g != null ? n.sodium_100g * 2.5 : null) };
  const ingredients = p.ingredients_text_en || p.ingredients_text || "";
  const a = analyze(nums, { liquid, ingredients, nova: p.nova_group, serving: p.serving_quantity });
  const name = p.product_name_en || p.product_name || "Unnamed product";
  remember(text, name, a.tier || 0);
  let swaps = [];
  for (const [re, ids] of CATEGORY_SWAPS) if (re.test(cats + " " + name.toLowerCase())) { swaps = ids; break; }
  const similar = search(name.split(" ").slice(0, 3).join(" "), FOODS, 3).filter((f) => f.tier > 1);
  res.innerHTML = verdictHTML(a, nums, { name, brand: p.brands, img: p.image_front_small_url, qty: p.quantity, code: text, nutri: p.nutriscore_grade, nova: p.nova_group, ingredients, liquid, swaps, similar });
  $("#cpv", res) && ($("#cpv", res).onclick = () => copyText(`${name}: ${a.tier ? TIERS[a.tier].name : "unknown"}. ${a.reasons.map((r) => r.text).join(" ")}`));
}

export function verdictHTML(a, nums, o = {}) {
  if (!a.tier) return `<div class="card">${o.name ? `<h3>${esc(o.name)}</h3>` : ""}<ul class="reasons">${a.reasons.map((r) => `<li class="${r.level}">${esc(r.text)}</li>`).join("")}</ul></div>`;
  const T = TIERS[a.tier];
  const L = o.liquid;
  const unit = L ? "ml" : "g";
  const row = (lab, key, v, max) => v == null || v === "" || isNaN(+v) ? "" :
    `<div class="r"><span>${lab}</span><span class="track"><span class="fill ${light(key, +v, L) || (key === "fibre" ? (+v >= 3 ? "lo" : "me") : "me")}" style="width:${Math.min(100, (+v / max) * 100)}%"></span></span><span class="v">${Math.round(+v * 10) / 10} g</span></div>`;
  const swaps = (o.swaps || []).map((id) => byId.get(id)).filter(Boolean);
  return `
  <div class="verdict${a.tier === 2 || a.tier === 3 ? " lt" : ""}" style="--tc:${T.color}">
    ${o.name ? `<div class="prod">${o.img ? `<img src="${esc(o.img)}" alt="" onerror="this.remove()">` : ""}<div><b>${esc(o.name)}</b><div class="small" style="opacity:.85">${esc([o.brand, o.qty].filter(Boolean).join(", "))}</div></div></div>` : ""}
    <h2>${esc(T.name)}</h2>${meter(a.tier, a.tier === 2 || a.tier === 3 ? "#2A1D00" : "#fff")}
    <p style="margin:0">${esc(T.what)}</p>
  </div>
  <div class="stats">
    ${a.sugarServing != null ? `<div class="stat"><b>${Math.round(a.tsp * 10) / 10}</b><span>teaspoons of sugar per serving</span></div>` : nums.sugars != null ? `<div class="stat"><b>${Math.round((nums.sugars / 4) * 10) / 10}</b><span>teaspoons of sugar per 100 ${unit}</span></div>` : ""}
    ${a.perServing != null ? `<div class="stat"><b>${Math.round(a.perServing)} g</b><span>carbs per serving, about ${Math.round((a.perServing / 15) * 10) / 10} carb portions</span></div>` : a.netCarbs != null ? `<div class="stat"><b>${Math.round(a.netCarbs)} g</b><span>net carbs per 100 ${unit}</span></div>` : ""}
    ${o.nutri ? `<div class="stat"><b>${esc(String(o.nutri).toUpperCase())}</b><span>Nutri-Score</span></div>` : ""}
    ${o.nova ? `<div class="stat"><b>${esc(o.nova)}</b><span>NOVA processing group, 1 to 4</span></div>` : ""}
  </div>
  <h3>Why</h3>
  <ul class="reasons">${a.reasons.map((r) => `<li class="${r.level}">${esc(r.text)}</li>`).join("")}</ul>
  <h3>Per 100 ${unit}</h3>
  <div class="nut">${row("Sugars", "sugars", nums.sugars, L ? 15 : 50)}${row("Carbs", "carbs", nums.carbs, 100)}${row("Fibre", "fibre", nums.fibre, 15)}${row("Protein", "protein", nums.protein, 40)}${row("Fat", "fat", nums.fat, 50)}${row("Saturated fat", "satfat", nums.satfat, 20)}${row("Salt", "salt", nums.salt, 4)}</div>
  ${o.ingredients ? `<h3>Ingredient X-ray</h3><p class="small muted"><mark class="s" style="background:var(--t4s)">sugars</mark> <mark class="r" style="background:var(--t3s)">refined starch</mark> <mark class="f" style="background:var(--t2s)">poor fats</mark></p><div class="xray">${xray(o.ingredients)}</div>` : ""}
  ${swaps.length ? `<h3 style="margin-top:18px">Buy or make this instead</h3><div class="swaplist">${swaps.map((s) => `<button data-food="${s.id}"><i class="dot d${s.tier}"></i><span><b>${esc(s.name)}</b><br><span class="small muted">${esc(s.why)}</span></span></button>`).join("")}</div>` : ""}
  ${o.similar && o.similar.length ? `<h3 style="margin-top:18px">Similar foods in the guide</h3><div class="swaplist">${o.similar.map((s) => `<button data-food="${s.id}"><i class="dot d${s.tier}"></i><b>${esc(s.name)}</b></button>`).join("")}</div>` : ""}
  <div class="actions">${o.code && !SAMPLE_PRODUCTS[o.code] ? `<a class="btn sm" href="https://world.openfoodfacts.org/product/${encodeURIComponent(o.code)}" target="_blank" rel="noopener">See on Open Food Facts</a>` : ""}<button class="btn sm ghost" id="cpv">Copy result</button></div>`;
}

// ---------- label checker ----------
const FIELDS = [["carbs", "Total carbohydrate"], ["sugars", "of which sugars"], ["fibre", "Dietary fibre"], ["protein", "Protein"], ["fat", "Total fat"], ["satfat", "Saturated fat"], ["salt", "Salt (or sodium in mg)"]];
const SAMPLES = {
  "Cream biscuit": { liquid: false, carbs: 70, sugars: 33, fibre: 1.5, protein: 6, fat: 20, satfat: 10, salt: 0.6, serving: 25, ingredients: "Refined wheat flour (maida), sugar, edible vegetable oil (palm), invert syrup, cocoa solids, milk solids, leavening agents, salt, emulsifier, artificial flavours" },
  "Plain rolled oats": { liquid: false, carbs: 66, sugars: 1, fibre: 10, protein: 13, fat: 7, satfat: 1.2, salt: 0.01, serving: 40, ingredients: "Rolled oats" },
  "Mango drink": { liquid: true, carbs: 14, sugars: 13.5, fibre: 0, protein: 0, fat: 0, satfat: 0, salt: 0.05, serving: 200, ingredients: "Water, sugar, mango pulp (10%), acidity regulator, stabiliser, antioxidant, permitted colour, added flavours" },
  "Masala namkeen": { liquid: false, carbs: 42, sugars: 3, fibre: 5, protein: 14, fat: 36, satfat: 12, salt: 2.2, serving: 30, ingredients: "Gram flour (besan), edible vegetable oil (palmolein), lentils, peanuts, salt, spices and condiments, citric acid" },
};

export function renderLabel(el) {
  const saved = store.get("label", { liquid: false });
  const code = store.get("labelCode", ""); if (code) store.set("labelCode", "");
  el.innerHTML = `
  <section class="page-h"><div class="wrap"><h1>Label checker</h1><p>Copy the per 100 g numbers from the back of any pack. You get the same five-step verdict, sugar in teaspoons, and an X-ray of the ingredients.</p></div></section>
  <section class="sec"><div class="wrap scan-grid">
    <form id="lf" autocomplete="off">
      ${code ? `<p class="alert amber">Barcode ${esc(code)} was not found, so check it here.</p>` : ""}
      ${cloudOn() ? `<div class="field photo-read"><label for="lphoto">Read the label from a photo</label>
        <label class="btn leaf" for="lphoto">Take or choose photos</label>
        <input type="file" id="lphoto" accept="image/*" capture="environment" multiple class="sr-only">
        <span class="small muted">One photo of the nutrition table, and one of the ingredients if you like. Check the numbers it fills in against the pack.</span>
        <p id="lpstat" class="small" aria-live="polite"></p></div>` : ""}
      <div class="field"><label>Try a sample label</label><div class="row">${Object.keys(SAMPLES).map((k) => `<button type="button" class="chip" data-sample="${esc(k)}">${esc(k)}</button>`).join("")}</div><span class="small muted">Samples use typical values for that kind of product, not a specific brand.</span></div>
      <div class="field"><label>Is it a drink?</label><div class="seg" role="group"><button type="button" data-liq="0">Food, per 100 g</button><button type="button" data-liq="1">Drink, per 100 ml</button></div></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:0 12px">
        ${FIELDS.map(([k, l]) => `<div class="field"><label for="n-${k}">${l}</label><input class="inp" id="n-${k}" name="${k}" inputmode="decimal" placeholder="g"></div>`).join("")}
        <div class="field"><label for="n-serving">Serving size</label><input class="inp" id="n-serving" name="serving" inputmode="decimal" placeholder="g or ml"></div>
      </div>
      <div class="field"><label for="n-ing">Ingredients (optional, paste or type)</label><textarea class="inp" id="n-ing" name="ingredients" placeholder="Refined wheat flour, sugar, palm oil…"></textarea></div>
      ${code && cloudOn() ? `<div class="save-prod"><h3>Add this product for everyone</h3><p class="small muted">Barcode ${esc(code)}. Once checked, the next person who scans it gets the verdict straight away.</p>
        <div class="field"><label for="n-name">Product name</label><input class="inp" id="n-name" maxlength="200" placeholder="Brand and product, as on the pack"></div>
        <button type="button" class="btn leaf" id="savep">Save to the shared database</button><p id="savestat" class="small" aria-live="polite"></p></div>` : ""}
      <div class="row"><button type="button" class="btn ghost" id="clr">Clear</button></div>
    </form>
    <div id="lres" aria-live="polite"></div>
  </div></section>`;
  const f = $("#lf", el);
  let liquid = !!saved.liquid;
  const fill = (d) => { liquid = !!d.liquid; for (const k of [...FIELDS.map((x) => x[0]), "serving"]) f.elements[k].value = d[k] ?? ""; f.elements.ingredients.value = d.ingredients || ""; upd(); };
  const read = () => { const d = { liquid }; for (const k of [...FIELDS.map((x) => x[0]), "serving"]) d[k] = f.elements[k].value.replace(",", ".").trim(); d.ingredients = f.elements.ingredients.value; return d; };
  const upd = () => {
    $$("[data-liq]", el).forEach((b) => b.classList.toggle("on", !!+b.dataset.liq === liquid));
    const d = read(); store.set("label", d);
    let salt = d.salt;
    if (salt !== "" && +salt > 20) salt = (+salt / 1000) * 2.5; // sodium in mg
    const nums = { carbs: d.carbs, sugars: d.sugars, fibre: d.fibre, protein: d.protein, fat: d.fat, satfat: d.satfat, salt: salt === "" ? null : salt };
    for (const k in nums) if (nums[k] === "") nums[k] = null;
    const a = analyze(nums, { liquid, ingredients: d.ingredients, serving: d.serving });
    $("#lres", el).innerHTML = verdictHTML(a, nums, { ingredients: d.ingredients, liquid });
    const c = $("#cpv", el); if (c) c.onclick = () => copyText(`${a.tier ? TIERS[a.tier].name : ""}: ${a.reasons.map((r) => r.text).join(" ")}`);
  };
  f.addEventListener("input", upd);
  $$("[data-liq]", el).forEach((b) => (b.onclick = () => { liquid = !!+b.dataset.liq; upd(); }));
  $$("[data-sample]", el).forEach((b) => (b.onclick = () => fill(SAMPLES[b.dataset.sample])));
  $("#clr", el).onclick = () => fill({ liquid: false });
  fill(saved);

  const photo = $("#lphoto", el);
  if (photo) photo.onchange = async () => {
    const st = $("#lpstat", el);
    if (!photo.files.length) return;
    if (!(await currentUser())) { st.textContent = "Sign in on the My log page to read labels from photos."; return; }
    st.textContent = "Reading the label…";
    try {
      const r = await readLabelPhotos(photo.files);
      const n = r.nutrients || {};
      fill({ liquid: r.liquid, ...Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v ?? ""])), serving: r.draft.serving_size_g ?? "", ingredients: r.draft.ingredients || "" });
      const nm = $("#n-name", el); if (nm && !nm.value) nm.value = [r.draft.brand, r.draft.product_name].filter(Boolean).join(" ");
      st.textContent = (r.convertedFromServing ? "The pack gave values per serving, so they were converted to per 100. " : "") + "Filled in. Check each number against the pack.";
    } catch (e) { st.textContent = e.message; }
    photo.value = "";
  };
  const sp = $("#savep", el);
  if (sp) sp.onclick = async () => {
    const st = $("#savestat", el), d = read();
    if (!(await currentUser())) { st.textContent = "Sign in on the My log page to add products."; return; }
    let salt = d.salt; if (salt !== "" && +salt > 20) salt = String((+salt / 1000) * 2.5);
    sp.disabled = true; st.textContent = "Saving…";
    try {
      await submitProduct({ barcode: code, name: $("#n-name", el).value, liquid, ingredients: d.ingredients, serving_g: d.serving === "" ? null : +d.serving,
        nutriments: { carbs: d.carbs, sugars: d.sugars, fibre: d.fibre, protein: d.protein, fat: d.fat, satfat: d.satfat, salt } });
      st.textContent = "Saved. It goes live once it has been checked.";
    } catch (e) { st.textContent = e.message; sp.disabled = false; }
  };
}
