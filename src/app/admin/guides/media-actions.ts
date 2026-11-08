"use server";

import { editorAccess } from "../../../lib/auth/guard";
import { uploadGuideImage } from "../../../lib/media/storage";

const guideIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function uploadGuideMedia(form: FormData) {
  const access = await editorAccess({ preserveInvalidSession: true });
  if (access.kind !== "editor") return { kind: "forbidden" as const };

  const guideId = form.get("guideId");
  const file = form.get("file");
  if (typeof guideId !== "string" || !guideIdPattern.test(guideId) || typeof File === "undefined" || !(file instanceof File))
    return { kind: "invalid" as const, message: "Choose an image for this guide." };

  try {
    return await uploadGuideImage(guideId.toLowerCase(), file);
  } catch {
    return { kind: "unavailable" as const };
  }
}
