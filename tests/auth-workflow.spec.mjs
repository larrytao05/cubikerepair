import { test } from "@playwright/test";
import { spawnSync } from "node:child_process";

for (const file of [
  "tests/auth-boundaries.mjs",
  "tests/auth-refresh.mjs",
  "tests/auth-expired.mjs",
  "tests/editor-list.mjs",
  "tests/editor-form.mjs",
  "tests/media-auth-outage.mjs",
]) {
  test(`real editor workflow: ${file}`, () => {
    test.setTimeout(180_000);
    const result = spawnSync(process.execPath, [file], {
      stdio: "inherit",
      env: process.env,
      timeout: 180_000,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${file} failed.`);
  });
}
