import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";

export function authAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_AUTH_ADMIN_SECRET_KEY;
  if (!url || !key) return null;

  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    return createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
  } catch {
    return null;
  }
}
