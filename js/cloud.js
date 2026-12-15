// Optional backend: sign-in, sync, product lookups and label reading through Supabase.
// Everything here is a no-op when js/config.js is empty, so the app keeps working offline and on its own.
import { CONFIG } from "./config.js";
import { store } from "./core.js";

export const cloudOn = () => !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
const fn = (name) => `${CONFIG.supabaseUrl.replace(/\/$/, "")}/functions/v1/${name}`;

let clientP;
export function client() {
  if (!cloudOn()) return Promise.resolve(null);
  if (!clientP) clientP = import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm").then(({ createClient }) =>
    createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true } }));
  return clientP;
}

export async function currentUser() {
  const c = await client(); if (!c) return null;
  const { data } = await c.auth.getSession();
  return data.session ? data.session.user : null;
}

// Finishes a sign-in when the person comes back from the email link (?code=...)
export async function completeSignIn() {
  if (!cloudOn() || !new URLSearchParams(location.search).has("code")) return;
  const c = await client();
  await c.auth.getSession(); // supabase-js exchanges the code here
  history.replaceState(null, "", location.pathname + "#me");
}

export async function sendSignInLink(email) {
  const c = await client();
  const { error } = await c.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(error.message);
}

export async function signOut() { const c = await client(); if (c) await c.auth.signOut(); }

async function authHeaders() {
  const c = await client();
  const { data } = await c.auth.getSession();
  return { apikey: CONFIG.supabaseAnonKey, authorization: `Bearer ${data.session ? data.session.access_token : CONFIG.supabaseAnonKey}` };
}

// Two-way sync. Local entries are keyed by their timestamp, so sending twice never duplicates.
export async function sync() {
  const c = await client(); const user = await currentUser();
  if (!c || !user) throw new Error("Sign in to sync.");
  const log = store.get("log", []), reads = store.get("reads", []), favs = store.get("favs", []);
  const real = (x) => !x.demo; // sample data stays on this device
  const up = [
    log.some(real) && c.from("meal_logs").upsert(log.filter(real).map((e) => ({ eaten_at: new Date(e.ts).toISOString(), meal: e.meal, food_ids: e.ids })), { onConflict: "user_id,eaten_at", ignoreDuplicates: true }),
    reads.some(real) && c.from("readings").upsert(reads.filter(real).map((r) => ({ taken_at: new Date(r.ts).toISOString(), mg_dl: r.mg, context: r.ctx })), { onConflict: "user_id,taken_at", ignoreDuplicates: true }),
    favs.length && c.from("favourites").upsert(favs.map((id) => ({ food_id: id })), { onConflict: "user_id,food_id", ignoreDuplicates: true }),
  ].filter(Boolean);
  for (const r of await Promise.all(up)) if (r.error) throw new Error(r.error.message);

  const [m, rd, fv] = await Promise.all([
    c.from("meal_logs").select("eaten_at, meal, food_ids").order("eaten_at", { ascending: false }).limit(2000),
    c.from("readings").select("taken_at, mg_dl, context").order("taken_at", { ascending: false }).limit(1000),
    c.from("favourites").select("food_id"),
  ]);
  for (const r of [m, rd, fv]) if (r.error) throw new Error(r.error.message);
  const byTs = (arr) => new Map(arr.map((x) => [x.ts, x]));
  const L = byTs(log); for (const x of m.data) { const ts = Date.parse(x.eaten_at); if (!L.has(ts)) L.set(ts, { ts, meal: x.meal, ids: x.food_ids }); }
  const R = byTs(reads); for (const x of rd.data) { const ts = Date.parse(x.taken_at); if (!R.has(ts)) R.set(ts, { ts, mg: x.mg_dl, ctx: x.context }); }
  store.set("log", [...L.values()].sort((a, b) => a.ts - b.ts));
  store.set("reads", [...R.values()].sort((a, b) => a.ts - b.ts));
  store.set("favs", [...new Set([...favs, ...fv.data.map((x) => x.food_id)])]);
  store.set("lastSync", Date.now());
}

// Deleting locally also deletes in the cloud when signed in.
export async function deleteRemote(kind, ts) {
  const c = await client(); if (!c || !(await currentUser())) return;
  const iso = new Date(+ts).toISOString();
  if (kind === "log") await c.from("meal_logs").delete().eq("eaten_at", iso);
  if (kind === "read") await c.from("readings").delete().eq("taken_at", iso);
}

export async function lookupViaCloud(code) {
  const res = await fetch(fn("product") + "?code=" + encodeURIComponent(code), { headers: { apikey: CONFIG.supabaseAnonKey, authorization: `Bearer ${CONFIG.supabaseAnonKey}` }, signal: AbortSignal.timeout(12000) });
  if (res.status === 404) return { notFound: true };
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Lookup failed (" + res.status + ")");
  return j;
}

// Shrinks a phone photo to a size the label reader accepts, as base64 JPEG.
async function photoToBase64(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Could not open that photo")); i.src = url; });
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.85).split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}

export async function readLabelPhotos(files) {
  const images = await Promise.all([...files].slice(0, 2).map(async (f) => ({ media_type: "image/jpeg", data: await photoToBase64(f) })));
  const res = await fetch(fn("read-label"), { method: "POST", headers: { ...(await authHeaders()), "content-type": "application/json" }, body: JSON.stringify({ images }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Could not read the label (" + res.status + ")");
  return j;
}

export async function submitProduct(p) {
  const res = await fetch(fn("submit-product"), { method: "POST", headers: { ...(await authHeaders()), "content-type": "application/json" }, body: JSON.stringify(p) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Could not save (" + res.status + ")");
  return j;
}
