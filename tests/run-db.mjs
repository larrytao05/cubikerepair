import { execFileSync, spawnSync } from "node:child_process";

let status;
try {
  status = JSON.parse(execFileSync("npx", ["supabase", "status", "--output", "json"], { encoding: "utf8" }));
} catch {
  throw new Error("Unable to read local Supabase test credentials.");
}

const publicKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const serviceKey = status.SERVICE_ROLE_KEY;
if (!status.API_URL || !publicKey || !serviceKey) throw new Error("Local Supabase is missing test credentials.");
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(new URL(status.API_URL).hostname)) throw new Error("DB tests require local Supabase.");
if (process.env.TEST_SERVICE_KEY && process.env.TEST_SERVICE_KEY !== serviceKey) throw new Error("Refusing a test service key that does not match local Supabase.");

const result = spawnSync(process.execPath, [
  "--conditions=react-server",
  "--import",
  "tsx",
  "--test",
  "--test-concurrency=1",
  "tests/database.test.mjs",
  "tests/directory-database.test.mjs",
  "tests/provider-write.test.mjs",
  "tests/guide-write.test.mjs",
  "tests/authorization-rpc.test.mjs",
  "tests/media-boundaries.test.mjs",
  "tests/admin-access.test.mjs",
  "tests/admin-membership.test.mjs",
], {
  stdio: "inherit",
  env: {
    ...process.env,
    SUPABASE_URL: status.API_URL,
    TEST_PUBLIC_KEY: publicKey,
    TEST_SERVICE_KEY: serviceKey,
  },
});
process.exit(result.status ?? 1);
