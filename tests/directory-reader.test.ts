import { test } from "node:test";
import assert from "node:assert/strict";
import { listRepairProviders } from "../src/lib/directory/queries";

test("directory preserves untagged providers, retained tags, and invalid filters", async () => {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.SUPABASE_URL = "http://localhost:54321";
  process.env.SUPABASE_PUBLISHABLE_KEY = "test-key";
  globalThis.fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
    if (url.pathname.endsWith("/repair_services")) return Response.json([{ guide_id: "guide-1", key: "flat", label: "Flat tire" }, { guide_id: "guide-2", key: "brake", label: "Brakes" }]);
    if (url.pathname.endsWith("/repair_providers")) {
      assert.equal(url.searchParams.get("is_listed"), "eq.true");
      const common = { kind: "bike_shop", street_address: "1 Main St", city: "Ithaca", state: "NY", zip: "14850", phone: null, website: null, visit_notes: null, photo_path: null, photo_alt: null };
      return Response.json([{ ...common, id: "1", name: "A", repair_provider_services: [] }, { ...common, id: "2", name: "B", repair_provider_services: [{ service_guide_id: "guide-1" }] }]);
    }
    if (url.pathname.endsWith("/guides")) return Response.json(null);
    throw new Error("Unexpected request");
  };
  try {
    const all = await listRepairProviders({ service: undefined });
    assert.deepEqual(all.providers.map((provider) => provider.id), ["1", "2"]);
    const filtered = await listRepairProviders({ service: "flat" });
    assert.deepEqual(filtered.providers.map((provider) => provider.id), ["2"]);
    assert.equal(filtered.selectedService?.guideUrl, null);
    const empty = await listRepairProviders({ service: "brake" });
    assert.equal(empty.count, 0);
    assert.equal(empty.selectedService?.key, "brake");
    const invalid = await listRepairProviders({ service: ["flat", "brake"] });
    assert.equal(invalid.invalidService, true);
    assert.equal(invalid.count, 2);
    globalThis.fetch = async () => { throw new Error("private diagnostic"); };
    await assert.rejects(listRepairProviders({ service: undefined }), { message: "Unable to load repair providers." });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = originalKey;
  }
});
