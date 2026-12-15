import { TIERS, badge, byId, esc, $, $$, toast, store, favs, dayKey, today, copyText, openSheet, closeSheet } from "./core.js";
import { sampleWeek } from "./samples.js";
import { cloudOn, currentUser, sendSignInLink, signOut, sync, deleteRemote } from "./cloud.js";

const CTX = ["Fasting", "Before meal", "2 hours after meal", "Bedtime", "Random"];
const toMg = (v, u) => (u === "mmol" ? v * 18 : v);
const show = (mg, u) => (u === "mmol" ? (mg / 18).toFixed(1) : Math.round(mg));

function target(ctx) { return ctx === "2 hours after meal" ? [70, 180] : ctx === "Fasting" || ctx === "Before meal" ? [80, 130] : [70, 180]; }

export function renderMe(el) {
  const unit = store.get("unit", "mg");
  const U = unit === "mmol" ? "mmol/L" : "mg/dL";
  const log = store.get("log", []);
  const reads = store.get("reads", []).sort((a, b) => a.ts - b.ts);

  // last 7 days of tiers
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(dayKey(d)); }
  const perDay = Object.fromEntries(days.map((d) => [d, [0, 0, 0, 0, 0, 0]]));
  for (const e of log) { const k = dayKey(e.ts); if (perDay[k]) for (const id of e.ids) { const f = byId.get(id); if (f) perDay[k][f.tier]++; } }
  const maxDay = Math.max(4, ...days.map((d) => perDay[d].reduce((a, b) => a + b, 0)));

  // streak: consecutive logged days ending today/yesterday with no tier 5
  const logged = new Map();
  for (const e of log) { const k = dayKey(e.ts); const bad = e.ids.some((id) => (byId.get(id) || {}).tier === 5); logged.set(k, (logged.get(k) || false) || bad); }
  let streak = 0; const d = new Date();
  if (!logged.has(today())) d.setDate(d.getDate() - 1);
  while (logged.has(dayKey(d)) && !logged.get(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }

  const todays = log.filter((e) => dayKey(e.ts) === today());
  const todayItems = todays.flatMap((e) => e.ids.map((id) => byId.get(id)).filter(Boolean));
  const good = todayItems.length ? Math.round((todayItems.filter((f) => f.tier === 1).length / todayItems.length) * 100) : null;
  const last14 = reads.filter((r) => r.ts > Date.now() - 14 * 864e5);
  const inRange = last14.length ? Math.round((last14.filter((r) => r.mg >= 70 && r.mg <= 180).length / last14.length) * 100) : null;
  const latest = reads[reads.length - 1];
  const hasDemo = log.some((e) => e.demo) || reads.some((r) => r.demo);
  const fv = [...favs()].map((id) => byId.get(id)).filter(Boolean);

  el.innerHTML = `
  <section class="page-h"><div class="wrap"><h1>My log</h1><p>Meals and sugar readings, kept only on this device. Nothing is sent anywhere.</p>${hasDemo ? `<p><b>Sample week loaded.</b> These meals and readings are made up to show how the page works.</p>` : !log.length && !reads.length ? `<p><button class="btn light" id="demo2">See it with a sample week</button></p>` : ""}</div></section>
  <section class="sec"><div class="wrap">
    <div class="stats">
      <div class="stat"><b>${good == null ? "–" : good + "%"}</b><span>of today's foods are tier 1</span></div>
      <div class="stat"><b>${streak}</b><span>day streak with no tier 5 food</span></div>
      <div class="stat"><b>${inRange == null ? "–" : inRange + "%"}</b><span>readings in 70 to 180 mg/dL, last 14 days</span></div>
      <div class="stat"><b>${latest ? show(latest.mg, unit) : "–"}</b><span>latest reading, ${U}</span></div>
    </div>
    ${latest && latest.mg < 70 ? `<div class="alert red"><b>Your last reading was low.</b> Take 15 g of fast sugar (half a glass of juice or 3 to 4 glucose tablets), wait 15 minutes, check again. If you feel confused or faint, get help now. <a href="#learn">More</a></div>` : ""}
    ${latest && latest.mg >= 250 ? `<div class="alert amber"><b>Your last reading was high.</b> Drink water, check again in a few hours, and call your doctor if it stays this high or you feel unwell.</div>` : ""}
  </div></section>
  <section class="sec alt"><div class="wrap two">
    <div>
      <h2>Last 7 days</h2><p class="muted small">Foods logged per day, coloured by tier.</p>
      <div class="week" role="img" aria-label="Foods logged per day by tier">${days.map((k) => { const c = perDay[k]; return `<div class="col">${[1, 2, 3, 4, 5].map((t) => c[t] ? `<i style="height:${(c[t] / maxDay) * 100}%;background:${TIERS[t].color}" title="${c[t]} ${esc(TIERS[t].name)}"></i>` : "").join("")}</div>`; }).join("")}</div>
      <div class="week-l">${days.map((k) => `<span>${new Date(k + "T12:00").toLocaleDateString(undefined, { weekday: "short" })}</span>`).join("")}</div>
      <h3 style="margin-top:24px">Today</h3>
      <div class="log-list">${todays.length ? todays.slice().reverse().map((e) => `<div class="item"><span class="nm"><b>${esc(e.meal)}</b> <span class="muted small">${new Date(e.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span><br>${e.ids.map((id) => { const f = byId.get(id); return f ? `<span style="display:inline-block;margin:4px 14px 0 0">${badge(f.tier, f.name)}</span>` : ""; }).join("")}</span><button data-dellog="${e.ts}" aria-label="Delete">×</button></div>`).join("") : `<p class="muted">Nothing logged today. Use "Log as eaten" on any food, or log a whole plate from the <a href="#plate">plate builder</a>.</p>`}</div>
    </div>
    <div>
      <h2>Sugar readings</h2>
      <form id="rf" class="card">
        <div class="field"><label for="rv">Reading</label><div class="inline"><input class="inp" id="rv" inputmode="decimal" placeholder="${unit === "mmol" ? "e.g. 6.4" : "e.g. 118"}" required><div class="seg"><button type="button" data-u="mg" class="${unit === "mg" ? "on" : ""}">mg/dL</button><button type="button" data-u="mmol" class="${unit === "mmol" ? "on" : ""}">mmol/L</button></div></div></div>
        <div class="field"><label for="rc">When</label><select class="inp" id="rc">${CTX.map((c) => `<option>${c}</option>`).join("")}</select></div>
        <button class="btn leaf">Save reading</button>
      </form>
      <svg class="chart" id="chart" role="img" aria-label="Sugar readings chart"></svg>
      <p class="small muted">Shaded band: 70 to 180 mg/dL. Common targets are 80 to 130 fasting or before meals and under 180 two hours after eating, but your doctor may set different ones.</p>
      <div class="log-list">${reads.slice(-6).reverse().map((r) => { const [lo, hi] = target(r.ctx); const cls = r.mg < 70 ? 4 : r.mg > hi ? 3 : r.mg < lo ? 2 : 1; return `<div class="item"><i class="dot d${cls}"></i><span class="nm"><b>${show(r.mg, unit)} ${U}</b>, ${esc(r.ctx.toLowerCase())}<br><span class="small muted">${new Date(r.ts).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span></span><button data-delread="${r.ts}" aria-label="Delete">×</button></div>`; }).join("")}</div>
    </div>
  </div></section>
  <section class="sec"><div class="wrap two">
    <div><h2>Saved foods</h2>${fv.length ? `<div class="swaplist">${fv.map((f) => `<button data-food="${f.id}"><i class="dot d${f.tier}"></i><b>${esc(f.name)}</b></button>`).join("")}</div>` : `<p class="muted">Tap ☆ Save on any food to keep it here.</p>`}</div>
    <div><h2>Your data</h2>${cloudOn() ? `<div id="acct" class="acct" aria-live="polite"></div>` : ""}<p class="muted">${cloudOn() ? "Without an account, everything stays in this browser." : "Everything lives in this browser."} Copy a backup to move it to another phone.</p>
      ${hasDemo ? `<p class="alert amber small">You are looking at a sample week. <button class="linkbtn" id="nodemo">Remove sample data</button></p>` : ""}
      <div class="row"><button class="btn" id="bk">Copy backup</button>${hasDemo ? "" : `<button class="btn" id="demo">Load a sample week</button>`}<button class="btn" id="rs">Restore</button><button class="btn ghost" id="wipe">Delete all</button></div></div>
  </div></section>`;

  // chart
  const svg = $("#chart", el);
  const drawChart = () => {
    const W = svg.clientWidth || 320, H = 220, p = { l: 36, r: 10, t: 10, b: 24 };
    const pts = reads.slice(-30);
    if (!pts.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Your readings will show here</text>`; return; }
    const ymin = Math.min(60, ...pts.map((r) => r.mg)) - 10, ymax = Math.max(220, ...pts.map((r) => r.mg)) + 10;
    const t0 = pts[0].ts, t1 = Math.max(pts[pts.length - 1].ts, t0 + 36e5);
    const x = (t) => p.l + ((t - t0) / (t1 - t0)) * (W - p.l - p.r), y = (v) => p.t + (1 - (v - ymin) / (ymax - ymin)) * (H - p.t - p.b);
    const ticks = [70, 130, 180].filter((v) => v > ymin && v < ymax);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = `<rect x="${p.l}" y="${y(180)}" width="${W - p.l - p.r}" height="${y(70) - y(180)}" fill="var(--t1s)"/>
      ${ticks.map((v) => `<line x1="${p.l}" x2="${W - p.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${p.l - 6}" y="${y(v) + 4}" text-anchor="end">${show(v, unit)}</text>`).join("")}
      ${pts.length > 1 ? `<polyline fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-opacity=".35" points="${pts.map((r) => `${x(r.ts)},${y(r.mg)}`).join(" ")}"/>` : ""}
      ${pts.map((r) => `<circle cx="${pts.length > 1 ? x(r.ts) : W / 2}" cy="${y(r.mg)}" r="5" fill="${r.mg < 70 ? "var(--t4)" : r.mg > target(r.ctx)[1] ? "var(--t3)" : "var(--t1)"}"><title>${show(r.mg, unit)} ${U}, ${esc(r.ctx)}</title></circle>`).join("")}
      <text x="${p.l}" y="${H - 6}">${new Date(t0).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</text><text x="${W - p.r}" y="${H - 6}" text-anchor="end">${new Date(t1).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</text>`;
  };
  const chartRO = new ResizeObserver(drawChart); chartRO.observe(svg);

  const rerender = () => renderMe(el);
  const loadDemo = () => {
    const w = sampleWeek(), had = favs();
    store.set("demoFavs", w.favs.filter((id) => !had.has(id)));
    store.set("log", [...store.get("log", []), ...w.log].sort((a, b) => a.ts - b.ts));
    store.set("reads", [...store.get("reads", []), ...w.reads].sort((a, b) => a.ts - b.ts));
    store.set("favs", [...new Set([...store.get("favs", []), ...w.favs])]);
    toast("Sample week loaded"); rerender();
  };
  const dropDemo = () => {
    store.set("log", store.get("log", []).filter((e) => !e.demo));
    store.set("reads", store.get("reads", []).filter((r) => !r.demo));
    const df = new Set(store.get("demoFavs", []));
    store.set("favs", store.get("favs", []).filter((id) => !df.has(id))); store.set("demoFavs", []);
    toast("Sample data removed"); rerender();
  };
  ["#demo", "#demo2"].forEach((s) => { const b = $(s, el); if (b) b.onclick = loadDemo; });
  const nd = $("#nodemo", el); if (nd) nd.onclick = dropDemo;
  $$("[data-u]", el).forEach((b) => (b.onclick = () => { store.set("unit", b.dataset.u); rerender(); }));
  $("#rf", el).onsubmit = (e) => {
    e.preventDefault();
    const v = parseFloat($("#rv", el).value.replace(",", "."));
    const mg = toMg(v, unit);
    if (!(mg >= 20 && mg <= 600)) { toast(`That does not look like a ${U} reading`); return; }
    const r = store.get("reads", []); r.push({ ts: Date.now(), mg: Math.round(mg), ctx: $("#rc", el).value }); store.set("reads", r.slice(-1000));
    toast("Reading saved"); rerender();
  };
  el.onclick = (e) => {
    const a = e.target.closest("[data-dellog]"), b = e.target.closest("[data-delread]");
    if (a) { store.set("log", store.get("log", []).filter((x) => String(x.ts) !== a.dataset.dellog)); deleteRemote("log", a.dataset.dellog).catch(() => {}); rerender(); }
    if (b) { store.set("reads", store.get("reads", []).filter((x) => String(x.ts) !== b.dataset.delread)); deleteRemote("read", b.dataset.delread).catch(() => {}); rerender(); }
  };
  $("#bk", el).onclick = () => copyText(JSON.stringify({ app: "thali-sense", v: 1, log: store.get("log", []), reads: store.get("reads", []), favs: store.get("favs", []), unit }));
  $("#rs", el).onclick = () => openSheet(`<h2 id="sheet-title">Restore a backup</h2><p class="muted">Paste the backup text you copied earlier. It replaces what is on this device.</p><textarea class="inp" id="rtext" rows="6"></textarea><div class="actions"><button class="btn leaf" id="rgo">Restore</button></div>`, (b) => {
    $("#rgo", b).onclick = () => {
      try { const j = JSON.parse($("#rtext", b).value); if (j.app !== "thali-sense") throw 0; store.set("log", j.log || []); store.set("reads", j.reads || []); store.set("favs", j.favs || []); if (j.unit) store.set("unit", j.unit); closeSheet(); toast("Restored"); rerender(); }
      catch { toast("That is not a Thali Sense backup"); }
    };
  });
  $("#wipe", el).onclick = () => openSheet(`<h2 id="sheet-title">Delete all your data?</h2><p>This removes your meal log, readings and saved foods from this browser. It cannot be undone.</p><div class="actions"><button class="btn pri" id="wgo">Delete everything</button><button class="btn" data-close>Keep it</button></div>`, (b) => {
    $("#wgo", b).onclick = () => { ["log", "reads", "favs", "plate", "scans"].forEach((k) => store.set(k, [])); closeSheet(); toast("Deleted"); rerender(); };
  });
  if (cloudOn()) renderAccount($("#acct", el), rerender);
}

async function renderAccount(box, rerender) {
  let user = null;
  try { user = await currentUser(); } catch { box.innerHTML = `<p class="small muted">Sign-in is unavailable right now. Your data is safe on this device.</p>`; return; }
  if (!user) {
    box.innerHTML = `<form id="sif" class="acct-form"><p><b>Keep your log on every device.</b> Sign in with your email and your meals, readings and saved foods sync. No password needed.</p>
      <div class="field"><label for="sie">Email</label><input class="inp" id="sie" type="email" autocomplete="email" required></div>
      <button class="btn leaf">Email me a sign-in link</button><p class="small" id="sis"></p></form>`;
    $("#sif", box).onsubmit = async (e) => {
      e.preventDefault(); const st = $("#sis", box);
      st.textContent = "Sending…";
      try { await sendSignInLink($("#sie", box).value.trim()); st.textContent = "Check your inbox and open the link on this device."; }
      catch (err) { st.textContent = err.message; }
    };
    return;
  }
  const last = store.get("lastSync", 0);
  box.innerHTML = `<p>Signed in as <b>${esc(user.email || "you")}</b>.<br><span class="small muted">${last ? "Last synced " + new Date(last).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Not synced yet"}</span></p>
    <div class="row"><button class="btn leaf" id="syn">Sync now</button><button class="btn ghost" id="so">Sign out</button></div><p class="small" id="sys"></p>`;
  $("#syn", box).onclick = async () => {
    const st = $("#sys", box); st.textContent = "Syncing…";
    try { await sync(); toast("Synced"); rerender(); } catch (err) { st.textContent = err.message; }
  };
  $("#so", box).onclick = async () => { await signOut(); rerender(); };
}
