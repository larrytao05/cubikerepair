import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getPublishedGuide } from "../guides/queries";
import type { Database } from "../supabase/database.types";

type Service = { key: string; label: string };
type Provider = {
  id: string; name: string; kind: "bike_shop" | "fixed_location_program";
  streetAddress: string; city: string; state: string; zip: string;
  phone: string | null; website: string | null; visitNotes: string | null;
  photoUrl: string | null; photoAlt: string | null; services: Service[];
};
export type Directory = {
  services: Service[];
  providers: Provider[];
  selectedService: (Service & { guideUrl: string | null }) | null;
  invalidService: boolean;
  count: number;
};

export async function listRepairProviders({ service }: { service: string | string[] | undefined }): Promise<Directory> {
  try {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error();
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
    const client = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    });
    const catalog: { guide_id: string; key: string; label: string }[] = [];
    const rows: { id: string; name: string; kind: string; street_address: string; city: string; state: string; zip: string; phone: string | null; website: string | null; visit_notes: string | null; photo_path: string | null; photo_alt: string | null; repair_provider_services: { service_guide_id: string }[] }[] = [];
    const pageSize = 1000;
    for (let start = 0; ; start += pageSize) {
      const result = await client.from("repair_services").select("guide_id,key,label").order("label").order("key").range(start, start + pageSize - 1);
      if (result.error) throw result.error;
      catalog.push(...result.data);
      if (result.data.length < pageSize) break;
    }
    for (let start = 0; ; start += pageSize) {
      const result = await client.from("repair_providers").select("id,name,kind,street_address,city,state,zip,phone,website,visit_notes,photo_path,photo_alt,repair_provider_services(service_guide_id)")
        .eq("is_listed", true).order("name").order("id").range(start, start + pageSize - 1);
      if (result.error) throw result.error;
      rows.push(...result.data);
      if (result.data.length < pageSize) break;
    }
    const selected = typeof service === "string" && service !== "" ? catalog.find((item) => item.key === service) : undefined;
    const invalidService = service !== undefined && service !== "" && !selected;
    const guide = selected ? await getPublishedGuide(selected.key) : null;
    const services = catalog.map(({ key, label }) => ({ key, label }));
    const providers = rows.filter((row) => !selected || row.repair_provider_services.some((item) => item.service_guide_id === selected.guide_id)).map((row): Provider => {
      if (row.kind !== "bike_shop" && row.kind !== "fixed_location_program") throw new Error();
      const assigned = new Set(row.repair_provider_services.map((item) => item.service_guide_id));
      return {
        id: row.id, name: row.name, kind: row.kind, streetAddress: row.street_address,
        city: row.city, state: row.state, zip: row.zip, phone: row.phone, website: row.website,
        visitNotes: row.visit_notes, photoUrl: row.photo_path, photoAlt: row.photo_alt,
        services: catalog.filter((item) => assigned.has(item.guide_id)).map(({ key, label }) => ({ key, label })),
      };
    });
    return { services, providers, selectedService: selected ? { key: selected.key, label: selected.label, guideUrl: guide ? `/guides/${encodeURIComponent(guide.slug)}` : null } : null, invalidService, count: providers.length };
  } catch {
    throw new Error("Unable to load repair providers.");
  }
}
