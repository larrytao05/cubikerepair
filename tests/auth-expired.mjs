import { localClient, deliveredCode, clearMail, sql } from "./auth-support.mjs";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const email = `ed02-${randomUUID()}@example.test`;
const client = localClient(process.env.TEST_SERVICE_KEY);
let id;
let browser;

try {
  const created = await client.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  assert.ifError(created.error);
  id = created.data.user.id;
  sql(
    `insert into private.guide_editors (user_id,enabled) values ('${id}',true)`,
  );
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const res = await page.goto("http://127.0.0.1:45422/admin/guides");
  assert.match(page.url(), /\/login/);
  assert.match(res.headers()["cache-control"], /private|no-store/);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page
    .getByText("If this account can sign in", { exact: false })
    .waitFor();
  await page.getByLabel("Six-digit code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page
    .getByText("That code is invalid or expired.", { exact: false })
    .waitFor();
  const token = await deliveredCode(email);
  sql(
    `update auth.users set recovery_sent_at=now()-interval '11 minutes', confirmation_sent_at=now()-interval '11 minutes' where id='${id}'`,
  );
  await page.getByLabel("Six-digit code").fill(token);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page
    .getByText("That code is invalid or expired.", { exact: false })
    .waitFor();
  await page.goto("http://127.0.0.1:45422/admin/guides");
  await page.waitForURL("**/login");
  console.log("PASS: expired delivered code rejected without session");
} finally {
  if (browser) await browser.close();
  if (id) await client.auth.admin.deleteUser(id);
  await clearMail(email);
}
