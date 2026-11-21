"use server";

import { revalidatePath } from "next/cache";
import { editorAccess } from "../../../lib/auth/guard";
import type { Json } from "../../../lib/supabase/database.types";

export type Outcome = { kind: "saved"; version: number } | { kind: "invalid"; errors: Record<string, string> } | { kind: "conflict" | "forbidden" | "uncertain" };

function outcome(value: unknown, id: string, version: number): Outcome {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { kind: "uncertain" };
  const result = Object.fromEntries(Object.entries(value));
  if (result.kind === "forbidden" || result.kind === "conflict") return { kind: result.kind };
  if (result.kind === "saved" && result.id === id && result.version === version + 1) return { kind: "saved", version: version + 1 };
  if (result.kind === "invalid" && result.errors && typeof result.errors === "object" && !Array.isArray(result.errors)) {
    const errors = Object.entries(result.errors);
    if (errors.length && errors.every(([, v]) => typeof v === "string")) {
      const messages: Record<string, string> = {};
      for (const [key, value] of errors) if (typeof value === "string") messages[key] = value;
      return { kind: "invalid", errors: messages };
    }
  }
  return { kind: "uncertain" };
}

export async function writeProvider(id: string, version: number, change: { kind: "save"; document: Json; services: string[] } | { kind: "visibility"; listed: boolean }): Promise<Outcome> {
  const access = await editorAccess({ preserveInvalidSession: true });
  if (access.kind !== "editor") return { kind: "forbidden" };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !Number.isInteger(version) || version < 0 || version > 2147483646) return { kind: "invalid", errors: { version: "Invalid provider identity or version." } };
  const result = change.kind === "save"
    ? await access.client.rpc("save_provider", { provider_id: id, expected_version: version, document: change.document, service_ids: change.services })
    : await access.client.rpc("set_provider_visibility", { provider_id: id, expected_version: version, listed: change.listed });
  if (result.error) return { kind: "uncertain" };
  const parsed = outcome(result.data, id, version);
  if (parsed.kind === "saved") { revalidatePath("/admin/shops"); revalidatePath("/shops"); }
  return parsed;
}
