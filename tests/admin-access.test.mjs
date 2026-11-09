import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { localClient, deliveredCode, clearMail } from "./auth-support.mjs";
import { sql } from "./support.mjs";

const suffix = randomUUID();
const adminEmail = `aa04-admin-${suffix}@example.test`;
const targetEmail = `aa04-target-${suffix}@example.test`;
const admin = localClient(process.env.TEST_SERVICE_KEY);
const anonymous = localClient(process.env.TEST_PUBLIC_KEY);
let adminId;
let targetId;
const fixtureIds = [];

test("admin membership RPC grants existing accounts and preserves trusted provenance", async () => {
  assert.ok(["127.0.0.1", "localhost", "::1", "[::1]"].includes(new URL(process.env.SUPABASE_URL).hostname));
  try {
    const [createdAdmin, createdTarget] = await Promise.all([
      admin.auth.admin.createUser({ email: adminEmail, email_confirm: true }),
      admin.auth.admin.createUser({ email: targetEmail, email_confirm: true }),
    ]);
    assert.ifError(createdAdmin.error);
    assert.ifError(createdTarget.error);
    adminId = createdAdmin.data.user.id;
    targetId = createdTarget.data.user.id;
    fixtureIds.push(adminId, targetId);
    sql(`insert into private.guide_editors (user_id) values ('${adminId}')`);

    const login = await anonymous.auth.signInWithOtp({ email: adminEmail, options: { shouldCreateUser: false } });
    assert.ifError(login.error);
    const verified = await anonymous.auth.verifyOtp({ email: adminEmail, token: await deliveredCode(adminEmail), type: "email" });
    assert.ifError(verified.error);

    const grant = await anonymous.rpc("enable_guide_editor", { p_email: ` ${targetEmail.toUpperCase()} ` });
    assert.ifError(grant.error);
    assert.equal(grant.data, "added");
    const provenance = sql(`select user_id || '|' || added_by::text || '|' || enabled from private.guide_editors where user_id='${targetId}'`);
    assert.equal(provenance, `${targetId}|${adminId}|true`);

    const duplicate = await anonymous.rpc("enable_guide_editor", { p_email: targetEmail });
    assert.ifError(duplicate.error);
    assert.equal(duplicate.data, "already_enabled");
    assert.equal(sql(`select added_by::text from private.guide_editors where user_id='${targetId}'`), adminId);

    const race = await admin.auth.admin.createUser({ email: `aa04-race-${suffix}@example.test`, email_confirm: true });
    assert.ifError(race.error);
    fixtureIds.push(race.data.user.id);
    const concurrent = await Promise.all([
      anonymous.rpc("enable_guide_editor", { p_email: race.data.user.email }),
      anonymous.rpc("enable_guide_editor", { p_email: race.data.user.email }),
    ]);
    assert.deepEqual(concurrent.map(({ data, error }) => { assert.ifError(error); return data; }).sort(), ["added", "already_enabled"]);

    const fillers = [];
    for (let index = 0; index < 22; index++) {
      const filler = await admin.auth.admin.createUser({ email: `aa04-page-${index}-${suffix}@example.test`, email_confirm: true });
      assert.ifError(filler.error);
      fillers.push(filler.data.user.id);
    }
    fixtureIds.push(...fillers);
    sql(`insert into private.guide_editors(user_id) values ${fillers.map((id) => `('${id}')`).join(",")}`);
    const first = await anonymous.rpc("list_guide_editors", { p_offset: 0 });
    const repeated = await anonymous.rpc("list_guide_editors", { p_offset: 0 });
    const second = await anonymous.rpc("list_guide_editors", { p_offset: 20 });
    assert.ifError(first.error);
    assert.ifError(repeated.error);
    assert.ifError(second.error);
    assert.equal(first.data.length, 21);
    assert.deepEqual(first.data, repeated.data, "page order should be stable when data is unchanged");
    const visible = new Set(first.data.slice(0, 20).map((row) => row.email));
    assert.ok(second.data.every((row) => !visible.has(row.email)), "adjacent pages must not duplicate displayed rows");
    assert.ok(second.data.length <= 21);

    const missing = await anonymous.rpc("enable_guide_editor", { p_email: `aa04-missing-${suffix}@example.test` });
    assert.ifError(missing.error);
    assert.equal(missing.data, "not_found");
    const denied = await localClient(process.env.TEST_PUBLIC_KEY).rpc("list_guide_editors", { p_offset: 0 });
    assert.equal(denied.error?.code, "42501");
    const directWrite = await anonymous.from("guide_editors").insert({ user_id: targetId });
    assert.ok(directWrite.error);

    const revokedTarget = await admin.auth.admin.createUser({ email: `aa04-revoke-${suffix}@example.test`, email_confirm: true });
    assert.ifError(revokedTarget.error);
    fixtureIds.push(revokedTarget.data.user.id);
    const revoke = spawn("docker", ["exec", "-i", "supabase_db_cubikerepair", "psql", "-U", "postgres", "-d", "postgres", "-At"]);
    let output = "";
    let errorText = "";
    const finished = new Promise((resolve, reject) => {
      revoke.once("close", (code) => code === 0 ? resolve() : reject(new Error(`Revocation transaction failed: ${errorText}`)));
    });
    revoke.stdout.on("data", (chunk) => { output += chunk; });
    revoke.stderr.on("data", (chunk) => { errorText += chunk; });
    const locked = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Revocation transaction did not lock caller: ${errorText}`)), 10_000);
      revoke.stdout.on("data", () => { if (output.includes("REVOKE_LOCKED")) { clearTimeout(timeout); resolve(); } });
      revoke.once("close", (code) => { if (code !== 0) { clearTimeout(timeout); reject(new Error(`Revocation transaction failed: ${errorText}`)); } });
    });
    revoke.stdin.end(`begin; update private.guide_editors set enabled=false where user_id='${adminId}'; \\echo REVOKE_LOCKED\nselect pg_sleep(1); commit;`);
    await locked;
    const grantDuringRevoke = await anonymous.rpc("enable_guide_editor", { p_email: revokedTarget.data.user.email });
    await finished;
    assert.equal(grantDuringRevoke.error?.code, "42501", "grant must observe revocation after the locking transaction commits");
    assert.equal(sql(`select count(*) from private.guide_editors where user_id='${revokedTarget.data.user.id}'`), "0");
  } finally {
    await clearMail(adminEmail);
    for (const id of fixtureIds) await admin.auth.admin.deleteUser(id);
    await clearMail(targetEmail);
  }
});
