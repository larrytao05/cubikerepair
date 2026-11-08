import "server-only";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { authClient } from "./client";

export async function editorAccess({ preserveInvalidSession = false } = {}) {
  const client = await authClient({ preserveInvalidSession });
  const { data, error } = await client.auth.getClaims();
  if (error) {
    if (isAuthRetryableFetchError(error)) {
      throw new Error("Unable to verify editor identity.");
    }
    return { kind: "anonymous" } as const;
  }
  if (!data?.claims?.sub) return { kind: "anonymous" } as const;
  const membership = await client.rpc("is_guide_editor");
  if (membership.error) throw new Error("Unable to check editor access.");
  return membership.data ? { kind: "editor", client } as const : { kind: "denied" } as const;
}

export async function requireEditor() {
  const access = await editorAccess();
  if (access.kind === "anonymous") redirect("/login");
  if (access.kind === "denied") redirect("/admin/access-required");
  return access.client;
}
