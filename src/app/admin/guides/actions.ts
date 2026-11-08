"use server";

import { editorAccess } from "../../../lib/auth/guard";
import { parseGuideDocument } from "../../../lib/guides/content";
import { parseWriteOutcome, type GuideWriteOutcome } from "../../../lib/guides/outcome";
import { revalidatePath } from "next/cache";

function refreshGuideViews(slug: FormDataEntryValue | null) {
  revalidatePath("/admin/guides");
  revalidatePath("/guides/[slug]", "page");
  revalidatePath("/guides");
  if (typeof slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) revalidatePath(`/guides/${slug}`);
}

function input(form: FormData) {
  const id = form.get("id");
  const version = form.get("version");
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || typeof version !== "string" || !/^\d+$/.test(version) || (!Number.isSafeInteger(Number(version)) || Number(version) > 2147483646)) return null;
  return { id, version: Number(version) };
}

export async function saveGuide(form: FormData): Promise<GuideWriteOutcome> {
  const access = await editorAccess({ preserveInvalidSession: true });
  if (access.kind !== "editor") return { kind: "forbidden" };
  const identity = input(form);
  const serialized = form.get("document");
  const status = form.get("status");
  if (!identity || typeof serialized !== "string" || (status !== "draft" && status !== "published")) return { kind: "invalid", errors: { document: "Invalid submission." } };
  if (new TextEncoder().encode(serialized).length > 524288)
    return { kind: "invalid", errors: { document: "This guide is larger than 512 KiB. Shorten some text and save again." } };
  let document: unknown;
  try { document = JSON.parse(serialized); } catch { return { kind: "invalid", errors: { document: "Invalid document." } }; }
  const parsed = parseGuideDocument(document, status);
  if (parsed.kind === "invalid") return parsed;
  const { data, error } = await access.client.rpc("save_guide", { guide_id: identity.id, expected_version: identity.version, document: parsed.document, result_status: status });
  if (error) return { kind: "uncertain" };
  const outcome = parseWriteOutcome(data, identity.id, identity.version, status);
  if (outcome.kind === "saved") refreshGuideViews(parsed.document.slug);
  return outcome;
}

export async function unpublishGuide(form: FormData): Promise<GuideWriteOutcome> {
  const access = await editorAccess({ preserveInvalidSession: true });
  if (access.kind !== "editor") return { kind: "forbidden" };
  const identity = input(form);
  if (!identity) return { kind: "invalid", errors: { version: "Invalid guide identity or version." } };
  const { data, error } = await access.client.rpc("unpublish_guide", { guide_id: identity.id, expected_version: identity.version });
  if (error) return { kind: "uncertain" };
  const outcome = parseWriteOutcome(data, identity.id, identity.version, "draft");
  if (outcome.kind === "saved") refreshGuideViews(form.get("slug"));
  return outcome;
}
