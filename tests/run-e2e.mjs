import { execFileSync, spawnSync } from "node:child_process";

let status;
try {
  status = JSON.parse(
    execFileSync("npx", ["supabase", "status", "--output", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
} catch {
  throw new Error("Unable to read local Supabase test credentials.");
}

const apiUrl = status.API_URL;
const publicKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const serviceKey = status.SERVICE_ROLE_KEY;
const storageKey = status.SECRET_KEY;
if (!apiUrl || !publicKey || !serviceKey || !storageKey || !status.DB_URL)
  throw new Error("Local Supabase is missing test credentials.");
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(new URL(apiUrl).hostname))
  throw new Error("Browser tests require local Supabase.");
if (process.env.TEST_SERVICE_KEY && process.env.TEST_SERVICE_KEY !== serviceKey)
  throw new Error("Refusing a test service key that does not match local Supabase.");

const operator = spawnSync(process.execPath, ["tests/auth-provision.mjs"], {
  stdio: "inherit",
  env: {
    PATH: process.env.PATH ?? "",
    SUPABASE_URL: apiUrl,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    SUPABASE_DB_URL: status.DB_URL,
  },
});
if (operator.error) throw operator.error;
if (operator.status !== 0) process.exit(operator.status ?? 1);

const appUrl = process.env.TEST_APP_URL ?? "http://127.0.0.1:45422";
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(new URL(appUrl).hostname))
  throw new Error("Browser tests require a local app URL.");
const browserEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL"].includes(name),
  ),
);
const result = spawnSync("npx", ["playwright", "test", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: {
    ...browserEnv,
    SUPABASE_URL: apiUrl,
    SUPABASE_STORAGE_SECRET_KEY: storageKey,
    SUPABASE_AUTH_ADMIN_SECRET_KEY: serviceKey,
    TEST_SERVICE_KEY: serviceKey,
    TEST_PUBLIC_KEY: publicKey,
    TEST_APP_URL: appUrl,
  },
});
process.exit(result.status ?? 1);
