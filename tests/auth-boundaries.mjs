import { localClient, deliveredCode, clearMail } from "./auth-support.mjs";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const email = `ed02-${randomUUID()}@example.test`,
  unknown = `ed02-${randomUUID()}@example.test`;
const admin = localClient(process.env.TEST_SERVICE_KEY);
const publicClient = localClient(process.env.TEST_PUBLIC_KEY);
let id, browser;

try {
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  assert.ifError(created.error);
  id = created.data.user.id;
  const signup = await publicClient.auth.signUp({
    email: unknown,
    password: "Valid-test-password-987!",
  });
  assert.ok(signup.error);
  assert.equal(signup.error.code, "signup_disabled");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:45422/login");
  await page.getByLabel("Email address").fill(unknown);
  await page.getByRole("button", { name: "Send code" }).click();
  await page
    .getByText("If this account can sign in", { exact: false })
    .waitFor();
  const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assert.ifError(listed.error);
  assert.ok(!listed.data.users.some((u) => u.email === unknown));
  await page.goto("http://127.0.0.1:45422/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page
    .getByText("If this account can sign in", { exact: false })
    .waitFor();
  const token = await deliveredCode(email);
  await page.getByRole("button", { name: "Resend code" }).click();
  await page.getByText("Please wait before requesting another code.").waitFor();
  await page.getByLabel("Six-digit code").fill(token);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/access-required");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");
  const reuse = await publicClient.auth.verifyOtp({
    email,
    token,
    type: "email",
  });
  assert.ok(reuse.error);
  assert.equal(reuse.data.session, null);
  const forge = await browser.newContext();
  await forge.addCookies([
    {
      name: "sb-127-auth-token",
      value: "forged",
      url: "http://127.0.0.1:45422",
    },
  ]);
  const forgedPage = await forge.newPage();
  await forgedPage.goto("http://127.0.0.1:45422/admin/guides");
  await forgedPage.waitForURL("**/login");
  await forge.close();
  console.log(
    "PASS: direct signup disabled, unknown generic/no account, resend limit, non-editor, reuse, forged cookie",
  );
} finally {
  if (browser) await browser.close();
  if (id) await admin.auth.admin.deleteUser(id);
  await clearMail(email);
}
