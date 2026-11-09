import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sql } from "./support.mjs";

const url = process.env.SUPABASE_URL;
const admin = createClient(url, process.env.TEST_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const publicKey = process.env.TEST_PUBLIC_KEY;
const password = `Test-${randomUUID()}!`;
const ids = Array.from({ length: 4 }, () => randomUUID());
const emails = ids.map(id => `aa03-${id}@example.test`);
const client = () => createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function createUser(index, isEditor = false, enabled = true) {
  const result = await admin.auth.admin.createUser({ id: ids[index], email: emails[index], password, email_confirm: true });
  assert.ifError(result.error);
  if (isEditor) sql(`insert into private.guide_editors(user_id, enabled) values ('${ids[index]}', ${enabled})`);
}

async function signedIn(index) {
  const user = client();
  const result = await user.auth.signInWithPassword({ email: emails[index], password });
  assert.ifError(result.error);
  return user;
}

test("admin membership RPCs enforce current membership and preserve grant provenance", async () => {
  try {
    await createUser(0, true);
    await createUser(1);
    await createUser(2, true, false);
    await createUser(3);

    const anonymous = await client().rpc("list_guide_editors", { p_offset: 0 });
    assert.equal(anonymous.error?.code, "42501");
    const ordinary = await signedIn(1);
    assert.equal((await ordinary.rpc("list_guide_editors", { p_offset: 0 })).error?.code, "42501");
    assert.equal((await ordinary.rpc("enable_guide_editor", { p_email: emails[3] })).error?.code, "42501");

    const editor = await signedIn(0);
    const notFound = await editor.rpc("enable_guide_editor", { p_email: `missing-${randomUUID()}@example.test` });
    assert.ifError(notFound.error);
    assert.equal(notFound.data, "not_found");

    const invalid = await editor.rpc("enable_guide_editor", { p_email: "not-an-email" });
    assert.equal(invalid.error?.code, "22023");
    const injectionLike = await editor.rpc("enable_guide_editor", { p_email: `a');select_pg_sleep(10);--@example.test` });
    assert.ifError(injectionLike.error);
    assert.equal(injectionLike.data, "not_found");

    const added = await editor.rpc("enable_guide_editor", { p_email: ` ${emails[1].toUpperCase()} ` });
    assert.ifError(added.error);
    assert.equal(added.data, "added");
    const provenance = sql(`select added_by::text || '|' || added_at::text from private.guide_editors where user_id='${ids[1]}'`);
    assert.ok(provenance.startsWith(`${ids[0]}|`));
    const duplicate = await editor.rpc("enable_guide_editor", { p_email: emails[1] });
    assert.ifError(duplicate.error);
    assert.equal(duplicate.data, "already_enabled");
    assert.equal(sql(`select added_by::text || '|' || added_at::text from private.guide_editors where user_id='${ids[1]}'`), provenance);

    const disabled = await editor.rpc("enable_guide_editor", { p_email: emails[2] });
    assert.ifError(disabled.error);
    assert.equal(disabled.data, "disabled");
    assert.equal(sql(`select enabled from private.guide_editors where user_id='${ids[2]}'`), "f");

    const listed = await editor.rpc("list_guide_editors", { p_offset: 0 });
    assert.ifError(listed.error);
    assert.ok(listed.data.some(row => row.email === emails[1]));
    assert.ok(listed.data.every(row => Object.keys(row).sort().join(",") === "added_at,email"));
    assert.equal((await editor.rpc("list_guide_editors", { p_offset: -1 })).error?.code, "22023");
    assert.equal((await editor.rpc("list_guide_editors", { p_offset: 1000001 })).error?.code, "22023");

    assert.throws(() => sql(`begin; set role authenticated; set request.jwt.claim.sub='${ids[0]}'; insert into private.guide_editors(user_id, added_by) values ('${ids[3]}', '${ids[0]}'); rollback;`), error => {
      assert.match(String(error.stderr), /ERROR:  42501:/);
      return true;
    });
    assert.equal(sql(`select count(*) from private.guide_editors where user_id='${ids[3]}'`), "0");

    sql(`update private.guide_editors set enabled=false where user_id='${ids[0]}'`);
    assert.equal((await editor.rpc("list_guide_editors", { p_offset: 0 })).error?.code, "42501");
    assert.equal((await editor.rpc("enable_guide_editor", { p_email: emails[3] })).error?.code, "42501");
  } finally {
    sql(`delete from auth.users where id in (${ids.map(id => `'${id}'`).join(",")})`);
  }
});
