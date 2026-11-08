import "server-only";
import { requireEditor } from "../auth/guard";

const PAGE_SIZE = 20;
export type EditorStatus = "all" | "draft" | "published";

export async function listEditorGuides({ query, status, page }: { query: string; status: EditorStatus; page: number }) {
  const client = await requireEditor();
  const start = (page - 1) * PAGE_SIZE;
  const search = () => client.rpc("search_editor_guides", { search_text: query, guide_status: status }, { count: "exact" });
  const result = await search().select("id,title,status,updated_at").order("title").order("id").range(start, start + PAGE_SIZE - 1);
  if (result.status === 416 && result.error?.code === "PGRST103") {
    const count = await client.rpc("search_editor_guides", { search_text: query, guide_status: status }, { count: "exact", head: true });
    if (count.error || count.count === null) throw new Error("Unable to load editor guides.");
    return { guides: [], count: count.count, totalPages: Math.ceil(count.count / PAGE_SIZE) };
  }
  if (result.error || result.count === null) throw new Error("Unable to load editor guides.");
  return { guides: result.data, count: result.count, totalPages: Math.ceil(result.count / PAGE_SIZE) };
}

export async function getEditorGuide(id: string) {
  const client = await requireEditor();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await client.from("guides").select("*,guide_supplies(*),guide_steps(*)").eq("id", id).maybeSingle();
  if (error) throw new Error("Unable to load editor guide.");
  if (!data) return null;
  return { ...data, guide_supplies: data.guide_supplies.sort((a, b) => a.position - b.position), guide_steps: data.guide_steps.sort((a, b) => a.position - b.position) };
}
