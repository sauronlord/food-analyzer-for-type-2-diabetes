// POST /functions/v1/read-label   (signed-in users only)
// Body: { images: [{ media_type: "image/jpeg", data: "<base64>" }] }   1 or 2 photos: nutrition table, ingredients
// Reads the nutrition label with Claude and returns a draft the user confirms before saving.
import Anthropic from "npm:@anthropic-ai/sdk@1.18.0";
import { json, cors } from "../_shared/http.ts";
import { adminClient, requestUser } from "../_shared/clients.ts";
import { analyze } from "../_shared/analyze.js";

const MODEL = Deno.env.get("CLAUDE_MODEL") ?? "claude-opus-5-5";
const DAILY_LIMIT = Number(Deno.env.get("READ_LABEL_DAILY_LIMIT") ?? 20);
const MAX_BYTES = 4_500_000; // per image, base64 length
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof TYPES)[number];

const nullableNumber = { anyOf: [{ type: "number" }, { type: "null" }] };
export const LABEL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["readable", "product_name", "brand", "basis", "serving_size_g", "nutrients", "ingredients", "notes"],
  properties: {
    readable: { type: "boolean", description: "false if no nutrition table can be read in the photos" },
    product_name: { anyOf: [{ type: "string" }, { type: "null" }] },
    brand: { anyOf: [{ type: "string" }, { type: "null" }] },
    basis: { type: "string", enum: ["per_100g", "per_100ml", "per_serving", "unknown"], description: "which column the numbers below were copied from" },
    serving_size_g: nullableNumber,
    nutrients: {
      type: "object",
      additionalProperties: false,
      required: ["carbs", "sugars", "fibre", "protein", "fat", "satfat", "salt", "sodium_mg"],
      properties: { carbs: nullableNumber, sugars: nullableNumber, fibre: nullableNumber, protein: nullableNumber, fat: nullableNumber, satfat: nullableNumber, salt: nullableNumber, sodium_mg: nullableNumber },
    },
    ingredients: { anyOf: [{ type: "string" }, { type: "null" }] },
    notes: { type: "string", description: "anything unclear, e.g. a blurred number" },
  },
} as const;

const SYSTEM = `You read photos of food packaging, usually from India, and copy the nutrition information exactly as printed.
- Prefer the "per 100 g" or "per 100 ml" column. Use the per-serving column only if there is no per-100 column, and say so in "basis".
- Copy numbers in grams. "Total sugars" goes in sugars; "added sugars" alone is not total sugars. Dietary fibre goes in fibre. Saturated fat goes in satfat.
- If the label gives sodium in mg instead of salt, put it in sodium_mg and leave salt null.
- Use null for anything you cannot read clearly. Never estimate or fill in typical values.
- Copy the ingredient list as printed, in English if both languages are present.`;

export type LabelDraft = {
  readable: boolean; product_name: string | null; brand: string | null; basis: string; serving_size_g: number | null;
  nutrients: Record<string, number | null>; ingredients: string | null; notes: string;
};

// Converts the model's reading to per-100 values the app uses.
export function normalise(d: LabelDraft) {
  const n = { ...d.nutrients };
  if (n.salt == null && n.sodium_mg != null) n.salt = Math.round((n.sodium_mg / 1000) * 2.5 * 100) / 100;
  delete n.sodium_mg;
  let per100 = n;
  if (d.basis === "per_serving" && d.serving_size_g) {
    const f = 100 / d.serving_size_g;
    per100 = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v == null ? null : Math.round(v * f * 10) / 10]));
  }
  return { liquid: d.basis === "per_100ml", nutrients: per100, convertedFromServing: d.basis === "per_serving" && !!d.serving_size_g };
}

export async function readLabel(client: Anthropic, images: { media_type: ImageType; data: string }[]): Promise<LabelDraft> {
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: LABEL_SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: [
        ...images.map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.media_type, data: img.data } })),
        { type: "text" as const, text: "Read the nutrition label and ingredients from these photos." },
      ],
    }],
  });
  if (response.stop_reason === "refusal") throw new Error("The label could not be read.");
  if (response.stop_reason === "max_tokens") throw new Error("The reading was cut off. Try one photo at a time.");
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return JSON.parse(text) as LabelDraft;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "Use POST" }, 405);

  const user = await requestUser(req);
  if (!user) return json(req, { error: "Sign in to read labels from photos." }, 401);

  const body = await req.json().catch(() => null);
  const images = Array.isArray(body?.images) ? body.images : [];
  if (images.length < 1 || images.length > 2) return json(req, { error: "Send one or two photos." }, 400);
  for (const img of images) {
    if (!TYPES.includes(img?.media_type) || typeof img?.data !== "string" || img.data.length > MAX_BYTES) {
      return json(req, { error: "Each photo must be a JPEG, PNG, WebP or GIF under about 3 MB." }, 400);
    }
  }

  const db = adminClient();
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await db.from("usage_events").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("kind", "read-label").gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT) return json(req, { error: `You can read ${DAILY_LIMIT} labels a day. Type the numbers in instead, or try tomorrow.` }, 429);
  await db.from("usage_events").insert({ user_id: user.id, kind: "read-label" });

  try {
    const draft = await readLabel(new Anthropic(), images);
    if (!draft.readable) return json(req, { draft, error: "No nutrition table found. Take the photo straight on, in good light, with the table filling the frame." }, 422);
    const norm = normalise(draft);
    const analysis = analyze(norm.nutrients, { liquid: norm.liquid, ingredients: draft.ingredients ?? "", serving: draft.serving_size_g });
    return json(req, { draft, ...norm, analysis });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(req, { error: "Too many requests right now. Try again in a minute." }, 503);
    if (e instanceof Anthropic.APIError) return json(req, { error: "The label reader is unavailable right now." }, 502);
    return json(req, { error: (e as Error).message }, 500);
  }
}

if (import.meta.main) Deno.serve(handler);
