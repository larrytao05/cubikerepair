"use server";

import { editorAccess } from "../../../lib/auth/guard";
import { uploadProviderImage } from "../../../lib/media/storage";

const providerIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function uploadProviderMedia(form: FormData) {
  const access = await editorAccess({ preserveInvalidSession: true });
  if (access.kind !== "editor") return { kind: "forbidden" as const };
  const providerId = form.get("providerId");
  const file = form.get("file");
  if (typeof providerId !== "string" || !providerIdPattern.test(providerId) || typeof File === "undefined" || !(file instanceof File))
    return { kind: "invalid" as const, message: "Choose an image for this provider." };
  try {
    const provider = await access.client.from("repair_providers").select("id").eq("id", providerId).maybeSingle();
    if (provider.error) return { kind: "unavailable" as const };
    if (!provider.data) return { kind: "invalid" as const, message: "Save this provider before uploading a photo." };
    return await uploadProviderImage(providerId, file);
  } catch {
    return { kind: "unavailable" as const };
  }
}
