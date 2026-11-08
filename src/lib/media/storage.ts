import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types";
import { isGuideMediaPath } from "../guides/content";
import { processUploadedImage } from "./image";

const BUCKET = "guide-media";

function mediaClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_STORAGE_SECRET_KEY;
  if (!url || !key) throw new Error("Private image storage is not configured.");
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
    return createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
  } catch {
    throw new Error("Private image storage is not configured.");
  }
}

export async function uploadGuideImage(guideId: string, file: File) {
  const image = await processUploadedImage(file);
  if (image.kind === "invalid") return image;
  const objectName = `${guideId}/${randomUUID()}.webp`;
  const { error } = await mediaClient().storage.from(BUCKET).upload(objectName, image.bytes, {
    contentType: "image/webp",
    cacheControl: "0",
    upsert: false,
  });
  if (error) return { kind: "unavailable" as const };
  return { kind: "uploaded" as const, path: `/guide-media/${objectName}` };
}

export async function downloadGuideImage(path: string) {
  if (!isGuideMediaPath(path)) return { kind: "missing" as const };
  const objectName = path.slice("/guide-media/".length);
  const { data, error } = await mediaClient().storage.from(BUCKET).download(objectName);
  if (error) return error.statusCode === "404" ? { kind: "missing" as const } : { kind: "unavailable" as const };
  if (!data) return { kind: "missing" as const };
  return { kind: "found" as const, data };
}
