import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";

const [operation, email] = process.argv.slice(2);
if (
  !["enable", "revoke"].includes(operation) ||
  !email ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
) {
  throw new Error("Usage: node scripts/editor.mjs enable|revoke EMAIL");
}
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL } =
  process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SUPABASE_DB_URL)
  throw new Error(
    "Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_DB_URL in the operator environment.",
  );
const client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
let user;
for (let page = 1; ; page++) {
  const result = await client.auth.admin.listUsers({ page, perPage: 100 });
  if (result.error) throw new Error("Unable to list Auth users.");
  user = result.data.users.find(
    (item) => item.email?.toLowerCase() === email.toLowerCase(),
  );
  if (user || result.data.users.length < 100) break;
}
if (!user && operation === "enable") {
  const result = await client.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (result.error || !result.data.user)
    throw new Error("Unable to create Auth user.");
  user = result.data.user;
}
if (!user) {
  console.log("No matching account; nothing to revoke.");
  process.exit(0);
}
const sql =
  operation === "enable"
    ? "insert into private.guide_editors (user_id, enabled) values (:'user_id', true) on conflict (user_id) do update set enabled = true;"
    : "update private.guide_editors set enabled = false where user_id = :'user_id';";
const result = spawnSync(
  "psql",
  [
    SUPABASE_DB_URL,
    "-X",
    "-v",
    "ON_ERROR_STOP=1",
    "-v",
    `user_id=${user.id}`,
    "-q",
  ],
  { input: sql, stdio: ["pipe", "ignore", "pipe"], encoding: "utf8" },
);
if (result.status !== 0) throw new Error("Unable to update editor membership.");
console.log(
  operation === "enable" ? "Editor access enabled." : "Editor access revoked.",
);
