import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { clearMail, deliveredCode, localClient, sql } from "./auth-support.mjs";

const appUrl = process.env.TEST_APP_URL;
const email = `media-outage-${randomUUID()}@example.test`;
const userId = randomUUID();
const guideId = randomUUID();
const objectName = `${guideId}/${randomUUID()}.webp`;
const imagePath = `/guide-media/${objectName}`;
const admin = localClient(process.env.TEST_SERVICE_KEY);
const objectBytes = readFileSync(new URL("./fixtures/media-red.webp", import.meta.url));
const modeFile = join(process.env.CUBIKE_TEST_DIR, "mode");
const requestLog = join(process.env.CUBIKE_TEST_DIR, "requests");
let browser;
let objectUploaded = false;

try {
  const user = await admin.auth.admin.createUser({ email, email_confirm: true });
  assert.equal(Boolean(user.error), false, "Disposable editor setup failed.");
  sql(`insert into private.guide_editors(user_id,enabled) values ('${user.data.user.id}',true)`);
  const upload = await admin.storage.from("guide-media").upload(objectName, objectBytes, {
    contentType: "image/webp",
    upsert: false,
  });
  assert.equal(Boolean(upload.error), false, "Private image fixture setup failed.");
  objectUploaded = true;

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`${appUrl}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByText("If this account can sign in", { exact: false }).waitFor();
  await page.getByLabel("Six-digit code").fill(await deliveredCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/guides");
  assert.equal(
    await page.evaluate(async (path) => (await fetch(path, { cache: "no-store" })).status, imagePath),
    200,
    "Active editor could not load the private image before the outage.",
  );

  const cookie = (await page.context().cookies()).find((item) => item.name.endsWith("auth-token"));
  assert.ok(cookie, "Editor session cookie was not set.");
  const session = JSON.parse(Buffer.from(cookie.value.slice(7), "base64url").toString());
  session.expires_at = 1;
  await page.context().addCookies([
    { ...cookie, value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}` },
  ]);

  const requestOffset = readFileSync(requestLog, "utf8").length;
  writeFileSync(modeFile, "fail-auth");
  const database = await admin.from("guides").select("id").limit(1);
  const storage = await admin.storage.from("guide-media").download(objectName);
  assert.equal(Boolean(database.error), false, "Database should remain healthy during the Auth outage.");
  assert.equal(Boolean(storage.error), false, "Storage should remain healthy during the Auth outage.");
  const failedStatus = await page.evaluate(
    async (path) => (await fetch(path, { cache: "no-store" })).status,
    imagePath,
  );
  const outageRequests = readFileSync(requestLog, "utf8").slice(requestOffset);
  assert.match(outageRequests, /\/auth\/v1\/token\?grant_type=refresh_token/);
  assert.equal(failedStatus, 503, "Auth infrastructure failure must remain a service error.");

  writeFileSync(modeFile, "normal");
  const recoveredStatus = await page.evaluate(
    async (path) => (await fetch(path, { cache: "no-store" })).status,
    imagePath,
  );
  assert.equal(recoveredStatus, 200, "The same editor session should recover when Auth returns.");
  console.log("PASS: private media returns 503 for an Auth outage and 200 after the same session recovers.");
} finally {
  writeFileSync(modeFile, "normal");
  if (browser) await browser.close();
  if (objectUploaded) await admin.storage.from("guide-media").remove([objectName]);
  await admin.auth.admin.deleteUser(userId);
  await clearMail(email);
}
