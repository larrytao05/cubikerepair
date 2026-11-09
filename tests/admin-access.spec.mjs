import { test } from "@playwright/test";
import { spawnSync } from "node:child_process";

test("admin access onboarding and retry workflow", () => {
  test.setTimeout(240_000);
  const result = spawnSync(process.execPath, ["tests/admin-access.mjs"], {
    stdio: "inherit",
    env: process.env,
    timeout: 240_000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("tests/admin-access.mjs failed.");
});
