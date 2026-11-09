import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { localClient, deliveredCode, clearMail } from "./auth-support.mjs";
import { sql } from "./support.mjs";

const suffix = randomUUID();
const adminEmail = `aa04-owner-${suffix}@example.test`;
const onboardEmail = `aa04-new-${suffix}@example.test`;
const providerEmail = `aa04-provider-${suffix}@example.test`;
const retryEmail = `aa04-retry-${suffix}@example.test`;
const lostEmail = `aa04-lost-${suffix}@example.test`;
const ordinaryEmail = `aa04-ordinary-${suffix}@example.test`;
const ordinaryTargetEmail = `aa04-nonadmin-target-${suffix}@example.test`;
const ordinaryPassword = `AA04-${randomUUID()}!`;
const appUrl = process.env.TEST_APP_URL ?? "http://127.0.0.1:45422";
const testDir = process.env.CUBIKE_TEST_DIR;
const service = localClient(process.env.TEST_SERVICE_KEY);
let adminId;
const guideIds = [];
let browser;
const mode = (value) => writeFileSync(join(testDir, "mode"), value);

async function login(page, email) {
  await page.goto(`${appUrl}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByText("If this account can sign in", { exact: false }).waitFor();
  await page.getByLabel("Six-digit code").fill(await deliveredCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function accountCount(email) {
  const result = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  assert.ifError(result.error);
  return result.data.users.filter((user) => user.email?.toLowerCase() === email.toLowerCase());
}

async function submitAdmin(page, email) {
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Add admin" }).click();
}

async function replayAdminAction(context, capture, replacement, asFile = false) {
  const replayPage = await context.newPage();
  try {
    await replayPage.goto(`${appUrl}/`);
    return await replayPage.evaluate(async ({ capture, replacement, asFile }) => {
      const form = new FormData();
      for (const entry of capture.entries) {
        if (entry.name === capture.emailField) {
          form.append(entry.name, asFile ? new File([replacement], "email.txt", { type: "text/plain" }) : replacement);
        } else if (entry.kind === "file") {
          form.append(entry.name, new File([new Uint8Array(entry.bytes)], entry.filename, { type: entry.type }));
        } else {
          form.append(entry.name, entry.value);
        }
      }
      const headers = new Headers({ "Next-Action": capture.actionId });
      for (const [name, value] of [["Next-Router-State-Tree", capture.routerState], ["Next-Url", capture.nextUrl], ["Rsc", capture.rsc], ["Accept", capture.accept]]) {
        if (value) headers.set(name, value);
      }
      const response = await fetch(capture.url, { method: "POST", headers, body: form, credentials: "same-origin" });
      return { status: response.status, text: await response.text() };
    }, { capture, replacement, asFile });
  } finally {
    await replayPage.close();
  }
}

try {
  assert.ok(testDir, "missing test-owned proxy directory");
  const created = await service.auth.admin.createUser({ email: adminEmail, email_confirm: true });
  assert.ifError(created.error);
  adminId = created.data.user.id;
  const ordinary = await service.auth.admin.createUser({ email: ordinaryEmail, password: ordinaryPassword, email_confirm: true });
  assert.ifError(ordinary.error);
  sql(`insert into private.guide_editors (user_id) values ('${adminId}')`);

  browser = await chromium.launch();
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await adminContext.newPage();
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
      const headers = new Headers(init.headers);
      if (headers.has("Next-Action") && init.body instanceof FormData) {
        const entries = [];
        for (const [name, value] of init.body.entries()) {
          if (value instanceof File) entries.push({ name, kind: "file", filename: value.name, type: value.type, bytes: Array.from(new Uint8Array(await value.arrayBuffer())) });
          else entries.push({ name, kind: "value", value });
        }
        window.__aa04CapturedAction = {
          url: typeof input === "string" ? new URL(input, location.href).href : input.url,
          actionId: headers.get("Next-Action"),
          routerState: headers.get("Next-Router-State-Tree"),
          nextUrl: headers.get("Next-Url"),
          rsc: headers.get("Rsc"),
          accept: headers.get("Accept"),
          entries,
        };
      }
      return originalFetch(input, init);
    };
  });
  await login(page, adminEmail);
  await page.waitForURL("**/admin/guides");
  await page.getByRole("link", { name: "Manage admins" }).click();
  await page.waitForURL("**/admin/admins");
  await page.getByRole("heading", { name: "Manage admins" }).waitFor();

  const shots = join(process.cwd(), "test-results", "admin-access");
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, "manage-admins.png"), fullPage: true });
  await submitAdmin(page, onboardEmail);
  await page.getByRole("status").getByText(/Admin access added/).waitFor();
  const capturedAction = await page.evaluate(() => window.__aa04CapturedAction ?? null);
  assert.ok(capturedAction?.actionId, "captured the admin add Server Action from the UI");
  const emailEntry = capturedAction.entries.find((entry) => entry.kind === "value" && entry.value === onboardEmail);
  assert.ok(emailEntry, "captured the submitted email field");
  capturedAction.emailField = emailEntry.name;
  await page.getByText(onboardEmail, { exact: true }).waitFor();
  await page.screenshot({ path: join(shots, "admin-added.png"), fullPage: true });
  assert.equal((await accountCount(onboardEmail)).length, 1, "expected exactly one Auth user");
  const onboard = (await accountCount(onboardEmail))[0];
  assert.equal(sql(`select added_by::text || '|' || enabled from private.guide_editors where user_id='${onboard.id}'`), `${adminId}|true`);

  const fileReplay = await replayAdminAction(page.context(), capturedAction, `aa04-file-${suffix}@example.test`, true);
  assert.equal(fileReplay.status, 200, "File-valued email reaches the action boundary");
  assert.ok(fileReplay.text.includes("Enter an email address."), "File-valued email is rejected as invalid");
  assert.equal((await accountCount(`aa04-file-${suffix}@example.test`)).length, 0);
  assert.equal(sql(`select count(*) from private.guide_editors e join auth.users u on u.id=e.user_id where lower(u.email)='aa04-file-${suffix}@example.test'`), "0");

  const ordinaryClient = localClient(process.env.TEST_PUBLIC_KEY);
  const ordinarySignIn = await ordinaryClient.auth.signInWithPassword({ email: ordinaryEmail, password: ordinaryPassword });
  assert.ifError(ordinarySignIn.error);
  const ordinaryContext = await browser.newContext();
  await ordinaryContext.addCookies([{ name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(ordinarySignIn.data.session)).toString("base64url")}`, url: appUrl }]);
  const deniedReplay = await replayAdminAction(ordinaryContext, capturedAction, ordinaryTargetEmail);
  await ordinaryContext.close();
  assert.equal(deniedReplay.status, 200, "non-admin replay reaches the Server Action");
  assert.ok(deniedReplay.text.includes("active admin access"), "non-admin replay is denied");
  assert.equal((await accountCount(ordinaryTargetEmail)).length, 0, "denied replay does not provision an Auth account");

  await submitAdmin(page, onboardEmail.toUpperCase());
  await page.getByRole("status").getByText(/already has admin access/).waitFor();
  assert.equal((await accountCount(onboardEmail)).length, 1);
  await page.reload();
  await page.getByText(onboardEmail, { exact: true }).waitFor();

  await mode("fail-auth-admin");
  await submitAdmin(page, providerEmail);
  await page.getByRole("status").getByText(/Unable to update admin access/).waitFor();
  assert.equal((await accountCount(providerEmail)).length, 0, "provider outage must not create an account");
  assert.equal(sql(`select count(*) from private.guide_editors e join auth.users u on u.id=e.user_id where lower(u.email)='${providerEmail}'`), "0");

  await mode("deny-final-enable");
  await submitAdmin(page, retryEmail);
  await page.getByRole("status").getByText(/active admin access/).waitFor();
  const orphan = await accountCount(retryEmail);
  assert.equal(orphan.length, 1, "Auth account should survive failed final grant");
  assert.equal(sql(`select count(*) from private.guide_editors where user_id='${orphan[0].id}'`), "0");
  await submitAdmin(page, retryEmail);
  await page.getByRole("status").getByText(/Admin access added/).waitFor();
  assert.equal((await accountCount(retryEmail)).length, 1, "retry must reuse the orphan Auth account");
  assert.equal(sql(`select added_by::text || '|' || enabled from private.guide_editors where user_id='${orphan[0].id}'`), `${adminId}|true`);

  await mode("drop-final-enable");
  await submitAdmin(page, lostEmail);
  await page.getByRole("status").getByText(/Unable to update admin access/).waitFor();
  const committed = await accountCount(lostEmail);
  assert.equal(committed.length, 1);
  assert.equal(sql(`select count(*) from private.guide_editors where user_id='${committed[0].id}'`), "1");
  await submitAdmin(page, lostEmail);
  await page.getByRole("status").getByText(/already has admin access/).waitFor();
  assert.equal((await accountCount(lostEmail)).length, 1);

  const newAdminContext = await browser.newContext();
  const newAdminPage = await newAdminContext.newPage();
  await login(newAdminPage, onboardEmail);
  await newAdminPage.waitForURL("**/admin/guides");
  await newAdminPage.getByRole("link", { name: "New guide" }).waitFor();
  await newAdminPage.getByRole("link", { name: "New guide" }).click();
  const onboardGuideId = await newAdminPage.locator("form[data-guide-id]").getAttribute("data-guide-id");
  guideIds.push(onboardGuideId);
  await newAdminPage.getByLabel("Title", { exact: true }).first().fill(`AA04 onboard ${suffix}`);
  await newAdminPage.getByLabel("URL slug").fill(`aa04-onboard-${suffix.replaceAll("-", "")}`);
  await newAdminPage.getByLabel("Summary").fill("Durable access check");
  await newAdminPage.locator('[name="introduction"]').fill("New admin can save drafts.");
  await newAdminPage.getByRole("button", { name: "Save draft" }).click();
  await newAdminPage.waitForURL(`**/admin/guides/${onboardGuideId}/edit`);
  await newAdminPage.getByText("Saved", { exact: true }).waitFor();
  const durable = await service.from("guides").select("id,status,title").eq("id", onboardGuideId).single();
  assert.ifError(durable.error);
  assert.equal(durable.data.status, "draft");
  await newAdminPage.reload();
  assert.equal(await newAdminPage.getByLabel("Title", { exact: true }).first().inputValue(), `AA04 onboard ${suffix}`);
  await newAdminContext.close();

  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${appUrl}/admin/admins`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `horizontal overflow at ${width}px`);
    if (width === 390) await page.screenshot({ path: join(shots, "approved-admins-390px.png"), fullPage: true });
  }
  await page.goto(`${appUrl}/`);
  assert.equal(await page.getByText(onboardEmail, { exact: true }).count(), 0, "public page exposed an admin email");
  console.log("PASS: admin UI, Auth provisioning, trusted membership, provider failure, orphan retry, OTP onboarding, durable draft and responsive/private rendering");
} finally {
  await mode("normal");
  if (browser) await browser.close();
  if (guideIds.length) sql(`delete from public.guides where id in (${guideIds.map((id) => `'${id}'`).join(",")})`);
  for (const email of [adminEmail, onboardEmail, providerEmail, retryEmail, lostEmail, ordinaryEmail, `aa04-file-${suffix}@example.test`, ordinaryTargetEmail]) {
    const users = await accountCount(email).catch(() => []);
    for (const user of users) await service.auth.admin.deleteUser(user.id);
    await clearMail(email);
  }
}
