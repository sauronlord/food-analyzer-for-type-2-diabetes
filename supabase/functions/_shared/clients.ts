import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.120.0";

// Service-role client: bypasses row-level security. Only use for reference data and admin work.
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
}

// Returns the signed-in user for this request, or null.
export async function requestUser(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { authorization: auth } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.getUser();
  return error ? null : data.user;
}
