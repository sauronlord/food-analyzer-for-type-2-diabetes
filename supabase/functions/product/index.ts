// GET /functions/v1/product?code=8901234567890
// Looks the barcode up in our own table first, then Open Food Facts, caches the result and grades it.
import { json, cors, isBarcode } from "../_shared/http.ts";
import { adminClient } from "../_shared/clients.ts";
import { fromOpenFoodFacts, grade, toAppShape, type ProductRow } from "../_shared/product.ts";

const CACHE_DAYS = 30;
const OFF_FIELDS = "code,product_name,product_name_en,brands,quantity,image_front_small_url,nutriments,ingredients_text,ingredients_text_en,nova_group,nutriscore_grade,categories_tags,serving_quantity,nutrition_data_per";
const USER_AGENT = Deno.env.get("OFF_USER_AGENT") ?? "ThaliSense/1.0 (type 2 diabetes food guide)";

export async function fetchOpenFoodFacts(code: string, fetcher: typeof fetch = fetch): Promise<ProductRow | null> {
  for (const host of ["world.openfoodfacts.org", "in.openfoodfacts.org"]) {
    const res = await fetcher(`https://${host}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(8000) });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}`);
    const j = await res.json();
    if (j?.product && j.status !== 0) return fromOpenFoodFacts(code, j.product);
  }
  return null;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  const code = new URL(req.url).searchParams.get("code") ?? (req.method === "POST" ? (await req.json().catch(() => ({}))).code : null);
  if (!isBarcode(code)) return json(req, { error: "Send a barcode of 8 to 14 digits as ?code=" }, 400);

  const db = adminClient();
  const { data: cached } = await db.from("products").select("*").eq("barcode", code).maybeSingle();
  const fresh = cached && (cached.source !== "off" || Date.now() - Date.parse(cached.fetched_at) < CACHE_DAYS * 864e5);
  if (fresh) {
    let row = cached as ProductRow;
    if (row.tier == null) { row = grade(row); await db.from("products").update({ tier: row.tier, reasons: row.reasons }).eq("barcode", code); }
    return json(req, { product: toAppShape(row) }, 200, { "cache-control": "public, max-age=3600" });
  }

  let row: ProductRow | null = null;
  try { row = await fetchOpenFoodFacts(code); }
  catch (e) {
    if (cached) return json(req, { product: toAppShape(cached as ProductRow), stale: true });
    return json(req, { error: `Product database unavailable: ${(e as Error).message}` }, 502);
  }
  if (!row) return json(req, { notFound: true }, 404);

  await db.from("products").upsert({ ...row, fetched_at: new Date().toISOString() });
  return json(req, { product: toAppShape(row) }, 200, { "cache-control": "public, max-age=3600" });
}

if (import.meta.main) Deno.serve(handler);
