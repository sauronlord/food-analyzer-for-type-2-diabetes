// POST /functions/v1/submit-product   (signed-in users only)
// Body: { barcode, name, brand?, liquid, nutriments: {carbs, sugars, ...}, ingredients?, serving_g? }
// Saves a missing product for review. Until an admin approves it, only the person who sent it sees it.
import { json, cors, isBarcode } from "../_shared/http.ts";
import { adminClient, requestUser } from "../_shared/clients.ts";
import { grade, type Nutrients } from "../_shared/product.ts";

const KEYS = ["carbs", "sugars", "fibre", "protein", "fat", "satfat", "salt"] as const;

export function validate(body: Record<string, unknown>): { ok: true; nutriments: Nutrients } | { ok: false; error: string } {
  if (!isBarcode(body.barcode)) return { ok: false, error: "Barcode must be 8 to 14 digits." };
  if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 200) return { ok: false, error: "Give the product a name." };
  const raw = (body.nutriments ?? {}) as Record<string, unknown>;
  const n = {} as Nutrients;
  for (const k of KEYS) {
    const v = raw[k];
    if (v === null || v === undefined || v === "") { n[k] = null; continue; }
    const x = Number(v);
    if (!isFinite(x) || x < 0 || x > 100) return { ok: false, error: `${k} must be between 0 and 100 g.` };
    n[k] = x;
  }
  if (n.sugars != null && n.carbs != null && n.sugars > n.carbs + 0.5) return { ok: false, error: "Sugars cannot be more than total carbohydrate." };
  if (n.satfat != null && n.fat != null && n.satfat > n.fat + 0.5) return { ok: false, error: "Saturated fat cannot be more than total fat." };
  if (KEYS.every((k) => n[k] == null)) return { ok: false, error: "Enter at least one nutrition value." };
  return { ok: true, nutriments: n };
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "Use POST" }, 405);
  const user = await requestUser(req);
  if (!user) return json(req, { error: "Sign in to add products." }, 401);
  const body = await req.json().catch(() => ({}));
  const v = validate(body);
  if (!v.ok) return json(req, { error: v.error }, 400);

  const db = adminClient();
  const { data, error } = await db.from("product_submissions").insert({
    user_id: user.id, barcode: body.barcode, name: String(body.name).trim(), brand: body.brand ? String(body.brand).slice(0, 200) : null,
    liquid: !!body.liquid, nutriments: v.nutriments, ingredients: body.ingredients ? String(body.ingredients).slice(0, 5000) : null,
    serving_g: Number(body.serving_g) > 0 ? Number(body.serving_g) : null,
  }).select("id").single();
  if (error) return json(req, { error: "Could not save. Try again." }, 500);

  const graded = grade({ barcode: body.barcode, name: body.name, brand: body.brand ?? null, quantity: null, image_url: null, liquid: !!body.liquid, nutriments: v.nutriments, ingredients: body.ingredients ?? null, serving_g: null, nova_group: null, nutriscore: null, categories: [], tier: null, reasons: [], source: "user", verified: false });
  return json(req, { id: data.id, status: "pending", tier: graded.tier }, 201);
}

if (import.meta.main) Deno.serve(handler);
