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
  await page.getByLabel("Six-digit code").fill(token);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/guides");
  await page.getByRole("heading", { name: "Manage guides" }).waitFor();
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name.endsWith("auth-token"));
  assert.ok(session);
  const data = JSON.parse(
    Buffer.from(session.value.slice(7), "base64url").toString(),
  );
  const parts = data.access_token.split(".");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  claims.exp = 1;
  parts[1] = Buffer.from(JSON.stringify(claims)).toString("base64url");
  data.access_token = parts.join(".");
  data.expires_at = 1;
  await page
    .context()
    .addCookies([
      {
        ...session,
        value:
          "base64-" + Buffer.from(JSON.stringify(data)).toString("base64url"),
      },
    ]);
  const refreshResponse = await page.reload();
  assert.equal(refreshResponse.status(), 200);
  assert.match(refreshResponse.headers()["cache-control"], /private|no-store/);
  assert.ok((await refreshResponse.allHeaders())["set-cookie"]);
  await page.getByRole("heading", { name: "Manage guides" }).waitFor();
  sql(`update private.guide_editors set enabled=false where user_id='${id}'`);
  await page.reload();
  await page.waitForURL("**/admin/access-required");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
  await page.goto("http://127.0.0.1:45422/admin/guides");
  await page.waitForURL("**/login");
  console.log(
    "PASS: delivered code, invalid code, refresh cookies/private response, revocation and sign-out",
  );
} finally {
  if (browser) await browser.close();
  if (id) await client.auth.admin.deleteUser(id);
  await clearMail(email);
}
