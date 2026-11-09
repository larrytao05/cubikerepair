import "server-only";
import { editorAccess } from "../auth/guard";
import { authAdminClient } from "./auth-admin";

const PAGE_SIZE = 20;
const MAX_EMAIL_LENGTH = 254;

export type AdminOutcome =
  | { kind: "added" }
  | { kind: "already_enabled" }
  | { kind: "disabled" }
  | { kind: "invalid" }
  | { kind: "denied" }
  | { kind: "unavailable" };

type MembershipOutcome = "added" | "already_enabled" | "not_found" | "disabled";
type EditorClient = Extract<Awaited<ReturnType<typeof editorAccess>>, { kind: "editor" }>["client"];

function normalizedEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

async function currentEditor() {
  try {
    const access = await editorAccess({ preserveInvalidSession: true });
    return access.kind === "editor" ? { kind: "editor" as const, client: access.client } : { kind: "denied" as const };
  } catch {
    return { kind: "unavailable" as const };
  }
}

function isMembershipOutcome(value: unknown): value is MembershipOutcome {
  return value === "added" || value === "already_enabled" || value === "not_found" || value === "disabled";
}

async function enableForCaller(client: EditorClient, email: string): Promise<{ kind: "outcome"; value: MembershipOutcome } | { kind: "denied" | "unavailable" }> {
  const { data, error } = await client.rpc("enable_guide_editor", { p_email: email });
  if (error) return { kind: error.code === "42501" ? "denied" : "unavailable" };
  return isMembershipOutcome(data) ? { kind: "outcome", value: data } : { kind: "unavailable" };
}

function resultForMembership(result: MembershipOutcome): AdminOutcome | null {
  if (result === "added" || result === "already_enabled" || result === "disabled") return { kind: result };
  return null;
}

export async function listAdmins({ page }: { page: number }) {
  if (!Number.isSafeInteger(page) || page < 1 || (page - 1) * PAGE_SIZE > 1_000_000) {
    throw new Error("Unable to load admins.");
  }
  const access = await currentEditor();
  if (access.kind !== "editor") throw new Error("Unable to load admins.");

  const { data, error } = await access.client.rpc("list_guide_editors", {
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error || !Array.isArray(data) || data.length > PAGE_SIZE + 1) throw new Error("Unable to load admins.");
  const rows = data.slice(0, PAGE_SIZE);
  if (rows.some((row) => typeof row.email !== "string" || typeof row.added_at !== "string")) {
    throw new Error("Unable to load admins.");
  }
  return {
    admins: rows.map(({ email, added_at }) => ({ email, added_at })),
    hasNext: data.length > PAGE_SIZE,
  };
}

export async function addAdmin(value: string): Promise<AdminOutcome> {
  if (typeof value !== "string") return { kind: "invalid" };
  const email = normalizedEmail(value);
  if (!email) return { kind: "invalid" };

  const access = await currentEditor();
  if (access.kind === "denied") return { kind: "denied" };
  if (access.kind === "unavailable") return { kind: "unavailable" };

  try {
    const existing = await enableForCaller(access.client, email);
    if (existing.kind !== "outcome") return { kind: existing.kind };
    const existingOutcome = resultForMembership(existing.value);
    if (existingOutcome) return existingOutcome;

    const admin = authAdminClient();
    if (!admin) return { kind: "unavailable" };
    const { error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    const duplicate = error?.code === "email_exists" || error?.code === "user_already_exists";
    if (error && !duplicate) return { kind: "unavailable" };

    const final = await enableForCaller(access.client, email);
    if (final.kind !== "outcome") return { kind: final.kind };
    return resultForMembership(final.value) ?? { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}
