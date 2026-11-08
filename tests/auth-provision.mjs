import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
if (new URL(process.env.SUPABASE_URL).hostname !== "127.0.0.1")
  throw new Error("Local Supabase required.");
const email = `ed02-${randomUUID()}@example.test`;
const admin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
let user;
try {
  for (const action of ["enable", "enable", "revoke", "revoke", "enable"])
    execFileSync("node", ["scripts/editor.mjs", action, email], {
      stdio: "ignore",
      env: process.env,
    });
  const result = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assert.ifError(result.error);
  const matches = result.data.users.filter((u) => u.email === email);
  assert.equal(matches.length, 1);
  user = matches[0];
  const enabled = execFileSync(
    "docker",
    [
      "exec",
      "-i",
      "supabase_db_cubikerepair",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-At",
    ],
    {
      input: `select enabled from private.guide_editors where user_id='${user.id}'`,
      encoding: "utf8",
    },
  ).trim();
  assert.equal(enabled, "t");
  console.log("PASS: maintainer enable and revoke are idempotent");
} finally {
  if (user) await admin.auth.admin.deleteUser(user.id);
}
