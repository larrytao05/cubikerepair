import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sql } from "./support.mjs";

const client = key => createClient("http://127.0.0.1:54321", key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = client(process.env.TEST_SERVICE_KEY), editor = client(process.env.TEST_PUBLIC_KEY), ordinary = client(process.env.TEST_PUBLIC_KEY), anonymous = client(process.env.TEST_PUBLIC_KEY);
const id = randomUUID(), editorId = randomUUID(), ordinaryId = randomUUID(), password = `Test-${randomUUID()}!`;
const document = { name: "Provider", kind: "bike_shop", street_address: "1 Main St", city: "Ithaca", state: "NY", zip: "14850", phone: null, website: null, visit_notes: null, photo_path: null, photo_alt: null };
const save = (caller, version, doc = document, services = []) => caller.rpc("save_provider", { provider_id: id, expected_version: version, document: doc, service_ids: services });
const visibility = (caller, version, listed) => caller.rpc("set_provider_visibility", { provider_id: id, expected_version: version, listed });
test("provider writes are atomic, guarded and reject stale edits", async () => {
  try {
    for (const [uid, c] of [[editorId, editor], [ordinaryId, ordinary]]) {
      const email = `${uid}@example.test`;
      assert.ifError((await admin.auth.admin.createUser({ id: uid, email, password, email_confirm: true })).error);
      assert.ifError((await c.auth.signInWithPassword({ email, password })).error);
    }
    sql(`insert into private.guide_editors(user_id) values ('${editorId}')`);
    assert.ok((await save(anonymous, 0)).error);
    assert.equal((await save(ordinary, 0)).data.kind, "forbidden");
    const service = sql("select guide_id from public.repair_services limit 1");
    assert.ok(service);
    const created = await save(editor, 0, document, [service]); assert.ifError(created.error); assert.equal(created.data.kind, "saved");
    assert.equal((await anonymous.from("repair_providers").select("id").eq("id", id)).data.length, 0);
    assert.equal((await visibility(ordinary, 1, true)).data.kind, "forbidden");
    assert.equal((await save(editor, 1, { ...document, photo_path: `/provider-media/${id}/${randomUUID()}.webp`, photo_alt: "Entrance" })).data.kind, "invalid");
    assert.equal((await visibility(editor, 1, true)).data.kind, "saved");
    assert.equal((await anonymous.from("repair_providers").select("id").eq("id", id)).data.length, 1);
    assert.equal((await save(editor, 1, { ...document, name: "Stale" }, [])).data.kind, "conflict");
    assert.equal((await save(editor, 2, { ...document, name: "Changed", website: "http://invalid.test" }, [])).data.kind, "invalid");
    assert.equal((await save(editor, 2, { ...document, name: "Changed" }, [randomUUID()])).data.kind, "invalid");
    assert.equal(sql(`select name from public.repair_providers where id='${id}'`), "Provider");
    assert.equal(sql(`select count(*) from public.repair_provider_services where provider_id='${id}'`), "1");
    assert.equal((await save(editor, 2, { ...document, name: "Changed" }, [])).data.kind, "saved");
    assert.equal(sql(`select count(*) from public.repair_provider_services where provider_id='${id}'`), "0");
    assert.equal((await visibility(editor, 2, false)).data.kind, "conflict");
    assert.equal((await visibility(editor, 3, false)).data.kind, "saved");
    assert.equal((await anonymous.from("repair_providers").select("id").eq("id", id)).data.length, 0);
    sql(`update private.guide_editors set enabled=false where user_id='${editorId}'`);
    assert.equal((await save(editor, 4)).data.kind, "forbidden");
    assert.equal((await visibility(editor, 4, true)).data.kind, "forbidden");
  } finally {
    sql(`delete from public.repair_providers where id='${id}'; delete from private.guide_editors where user_id='${editorId}'`);
    await admin.auth.admin.deleteUser(editorId); await admin.auth.admin.deleteUser(ordinaryId);
  }
});
