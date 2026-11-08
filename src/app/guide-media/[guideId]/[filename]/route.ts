import { authClient } from "../../../../lib/auth/client";
import { editorAccess } from "../../../../lib/auth/guard";
import { isGuideMediaPath } from "../../../../lib/guides/content";
import { downloadGuideImage } from "../../../../lib/media/storage";

type RouteContext = { params: Promise<{ guideId: string; filename: string }> };

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

function missing() {
  return new Response(null, { status: 404, headers: privateHeaders });
}

function unavailable() {
  return new Response(null, { status: 503, headers: privateHeaders });
}

async function isPublishedReference(guideId: string, path: string) {
  const client = await authClient();
  const guide = await client.from("guides").select("compatibility_image_path")
    .eq("id", guideId).eq("status", "published").maybeSingle();
  if (guide.error) throw new Error("Unable to check guide media access.");
  if (guide.data?.compatibility_image_path === path) return true;
  const steps = await client.from("guide_steps").select("id")
    .eq("guide_id", guideId).eq("image_path", path).limit(1);
  if (steps.error) throw new Error("Unable to check guide media access.");
  return steps.data.length > 0;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { guideId, filename } = await params;
  const path = `/guide-media/${guideId}/${filename}`;
  if (!isGuideMediaPath(path)) return missing();

  try {
    const access = await editorAccess();
    if (access.kind !== "editor" && !(await isPublishedReference(guideId, path))) return missing();
    const result = await downloadGuideImage(path);
    if (result.kind === "missing") return missing();
    if (result.kind !== "found") return unavailable();
    return new Response(result.data, {
      status: 200,
      headers: { ...privateHeaders, "Content-Type": "image/webp" },
    });
  } catch {
    return unavailable();
  }
}
