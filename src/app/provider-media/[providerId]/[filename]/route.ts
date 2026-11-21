import { authClient } from "../../../../lib/auth/client";
import { editorAccess } from "../../../../lib/auth/guard";
import { downloadProviderImage, isProviderMediaPath } from "../../../../lib/media/storage";

type RouteContext = { params: Promise<{ providerId: string; filename: string }> };
const headers = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: RouteContext) {
  const { providerId, filename } = await params;
  const path = `/provider-media/${providerId}/${filename}`;
  if (!isProviderMediaPath(path)) return new Response(null, { status: 404, headers });
  try {
    const access = await editorAccess();
    if (access.kind !== "editor") {
      const client = await authClient();
      const provider = await client.from("repair_providers").select("id")
        .eq("id", providerId).eq("is_listed", true).eq("photo_path", path).maybeSingle();
      if (provider.error) throw new Error("Unable to check provider media access.");
      if (!provider.data) return new Response(null, { status: 404, headers });
    }
    const result = await downloadProviderImage(path);
    if (result.kind === "missing") return new Response(null, { status: 404, headers });
    if (result.kind !== "found") return new Response(null, { status: 503, headers });
    return new Response(result.data, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
