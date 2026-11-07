import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Database, Tables } from "../supabase/database.types";

const PAGE_SIZE = 20;
type Difficulty = "beginner" | "intermediate" | "advanced";
type SupplyKind = "part" | "tool";

export type GuideSummary = Pick<Tables<"guides">, "id" | "slug" | "title" | "summary"> & { difficulty: Difficulty };
export type GuideSupply = Omit<Tables<"guide_supplies">, "kind"> & { kind: SupplyKind };
export type GuideStep = Tables<"guide_steps">;
export type Guide = Omit<Tables<"guides">, "difficulty" | "status"> & {
  difficulty: Difficulty;
  supplies: GuideSupply[];
  steps: GuideStep[];
};
export type GuideList = { guides: GuideSummary[]; count: number; query: string; page: number; pageSize: number; totalPages: number };

function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the server environment; see .env.example.");
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error();
    }
    return createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
  } catch {
    throw new Error("Invalid Supabase configuration; check SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the server environment.");
  }
}

function databaseError(operation: string, status: number, code?: string): never {
  console.error("Guide database request failed", { operation, status, code: code && /^[A-Z0-9]+$/.test(code) ? code : undefined });
  throw new Error("Unable to load guides from the database.");
}

function invalid(field: string): never {
  throw new Error(`Invalid published guide content: ${field}.`);
}
function required(value: string, field: string) {
  if (!value.trim()) invalid(field);
}
function optional(value: string | null, field: string) {
  if (value !== null) required(value, field);
}
function pair(a: string | null, b: string | null, field: string) {
  optional(a, field);
  optional(b, field);
  if ((a === null) !== (b === null)) invalid(field);
}
function url(value: string | null, field: string) {
  if (value === null) return;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) invalid(field);
  } catch {
    invalid(field);
  }
}
function image(path: string | null, alt: string | null, caption: string | null, field: string) {
  pair(path, alt, field);
  optional(caption, field);
  if (caption !== null && path === null) invalid(field);
  if (path !== null && (!/^\/images\/guides\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/.test(path))) invalid(field);
}
function difficulty(value: string): Difficulty {
  if (value !== "beginner" && value !== "intermediate" && value !== "advanced") invalid("difficulty");
  return value;
}
function summary(row: Pick<Tables<"guides">, "id" | "slug" | "title" | "summary" | "difficulty">): GuideSummary {
  required(row.id, "id");
  required(row.slug, "slug");
  required(row.title, "title");
  required(row.summary, "summary");
  return { ...row, difficulty: difficulty(row.difficulty) };
}

export async function listPublishedGuides({ query = "", page = 1 }: { query?: string; page?: string | number }): Promise<GuideList> {
  const normalizedQuery = query.trim().slice(0, 100);
  const parsedPage = typeof page === "number" ? page : /^\d+$/.test(page) ? Number(page) : 1;
  const normalizedPage = Number.isSafeInteger(parsedPage) && parsedPage > 0 && parsedPage <= Math.floor((Number.MAX_SAFE_INTEGER - PAGE_SIZE) / PAGE_SIZE) ? parsedPage : 1;
  const start = (normalizedPage - 1) * PAGE_SIZE;
  const supabase = client();
  const result = await supabase.rpc("search_published_guides", { search_text: normalizedQuery }, { count: "exact" })
    .select("id,slug,title,summary,difficulty")
    .order("title", { ascending: true })
    .order("id", { ascending: true })
    .range(start, start + PAGE_SIZE - 1);

  if (result.status === 416 && result.error?.code === "PGRST103") {
    const countResult = await supabase.rpc("search_published_guides", { search_text: normalizedQuery }, { count: "exact", head: true });
    if (countResult.error || countResult.count === null) {
      databaseError("count", countResult.status, countResult.error?.code);
    }
    return { guides: [], count: countResult.count, query: normalizedQuery, page: normalizedPage, pageSize: PAGE_SIZE, totalPages: Math.ceil(countResult.count / PAGE_SIZE) };
  }
  if (result.error || result.count === null) databaseError("list", result.status, result.error?.code);
  return { guides: result.data.map(summary), count: result.count, query: normalizedQuery, page: normalizedPage, pageSize: PAGE_SIZE, totalPages: Math.ceil(result.count / PAGE_SIZE) };
}

export async function getPublishedGuide(slug: string): Promise<Guide | null> {
  const { data, error, status: responseStatus } = await client().from("guides").select("*,guide_supplies(*),guide_steps(*)")
    .eq("slug", slug).eq("status", "published").maybeSingle();
  if (error) databaseError("detail", responseStatus, error.code);
  if (!data) return null;
  const { guide_supplies, guide_steps, status, ...guide } = data;
  if (status !== "published") invalid("status");
  summary(data);
  required(data.introduction, "introduction");
  for (const [field, value] of Object.entries({ compatibility_title: data.compatibility_title, compatibility_text: data.compatibility_text, compatibility_example: data.compatibility_example, help_text: data.help_text })) optional(value, field);
  image(data.compatibility_image_path, data.compatibility_image_alt, data.compatibility_image_caption, "compatibility image");
  pair(data.help_url, data.help_link_label, "help link");
  url(data.help_url, "help URL");
  pair(data.source_url, data.source_label, "source link");
  url(data.source_url, "source URL");
  if (!guide_supplies.length || !guide_steps.length || !data.pre_ride_checks.length) invalid("missing supplies, steps, or final checks");
  data.pre_ride_checks.forEach((check) => required(check, "final check"));
  const supplies = guide_supplies.map((supply): GuideSupply => {
    required(supply.name, "supply name");
    optional(supply.quantity_note, "quantity note");
    optional(supply.compatibility_note, "compatibility note");
    if (supply.kind !== "part" && supply.kind !== "tool") invalid("supply kind");
    if (!Number.isInteger(supply.position) || supply.position < 1) invalid("supply position");
    return { ...supply, kind: supply.kind };
  }).sort((a, b) => a.position - b.position);
  const steps = guide_steps.map((step) => {
    required(step.title, "step title");
    required(step.body, "step body");
    if (!Number.isInteger(step.position) || step.position < 1) invalid("step position");
    image(step.image_path, step.image_alt, step.image_caption, "step image");
    pair(step.reference_url, step.reference_label, "step reference");
    url(step.reference_url, "step reference URL");
    return step;
  }).sort((a, b) => a.position - b.position);
  return { ...guide, difficulty: difficulty(data.difficulty), supplies, steps };
}
