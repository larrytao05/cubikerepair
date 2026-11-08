import { chromium } from "playwright";
import { sql as query } from "./support.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { localClient, deliveredCode, clearMail, sql } from "./auth-support.mjs";

const tag = randomUUID().slice(0, 8),
  email = `ed05-${tag}@example.test`,
  recoveryEmail = `ed05-recovery-${tag}@example.test`,
  conflictEmail = `ed08-conflict-${tag}@example.test`;
const admin = localClient(process.env.TEST_SERVICE_KEY);
const mode = (value) =>
  writeFileSync(join(process.env.CUBIKE_TEST_DIR, "mode"), value);
function expiredSession(cookie) {
  const data = JSON.parse(Buffer.from(cookie.value.slice(7), "base64url").toString());
  const parts = data.access_token.split(".");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  claims.exp = 1;
  parts[1] = Buffer.from(JSON.stringify(claims)).toString("base64url");
  data.access_token = parts.join(".");
  data.expires_at = 1;
  return {
    accessToken: JSON.parse(Buffer.from(cookie.value.slice(7), "base64url").toString()).access_token,
    cookie: {
      ...cookie,
      value: `base64-${Buffer.from(JSON.stringify(data)).toString("base64url")}`,
    },
  };
}
let user, recoveryUser, conflictUser, browser, anonymousContext, conflictContext, guideId, retryGuideId;
const uploadedObjects = [];
const actionResponses = [];
try {
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  assert.ifError(created.error);
  user = created.data.user.id;
  sql(`insert into private.guide_editors (user_id) values ('${user}')`);
  browser = await chromium.launch();
  anonymousContext = await browser.newContext();
  const page = await browser.newPage();
  page.on("response", (response) => {
    if (response.request().method() === "POST")
      actionResponses.push({ status: response.status(), path: new URL(response.url()).pathname });
  });
  await page.goto("http://127.0.0.1:45422/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page
    .getByText("If this account can sign in", { exact: false })
    .waitFor();
  await page.getByLabel("Six-digit code").fill(await deliveredCode(email));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/guides");
  assert.equal(await page.getByRole("button", { name: "Sign out" }).count(), 1);
  await page.getByRole("link", { name: "New guide" }).click();
  guideId = await page.locator("form[data-guide-id]").getAttribute("data-guide-id");
  assert.ok(guideId, "missing stable new-guide identity before first save");
  const earlyImageInput = page.locator("#compatibility_image_path-upload");
  await earlyImageInput.setInputFiles(join(process.cwd(), "tests/fixtures/media-white.webp"));
  await page.locator('.image-field [role="status"]').filter({ hasText: "Uploading image…" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Save draft" }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Publish", exact: true }).isDisabled(), true);
  await page.getByText("Image uploaded. Add its alt text, then save the guide.", { exact: true }).waitFor();
  const earlyUploadedPath = await page.locator('[name="compatibility_image_path"]').inputValue();
  assert.match(earlyUploadedPath, new RegExp(`^/guide-media/${guideId}/[0-9a-f-]{36}\\.webp$`));
  uploadedObjects.push(earlyUploadedPath.slice("/guide-media/".length));
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${earlyUploadedPath}`)).status(), 404);
  await page.locator('[name="compatibility_image_alt"]').fill("Valve comparison");
  await page.locator('[name="compatibility_image_caption"]').fill("Valve types");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForFunction(() => document.activeElement?.id === "title");
  await page.getByLabel("Title", { exact: true }).first().fill(`ED05 ${tag}`);
  assert.equal(await page.getByLabel("URL slug").inputValue(), `ed05-${tag}`);
  await page.locator('[name="summary"]').fill("Short repair summary");
  await page.locator('[name="introduction"]').fill("Repair introduction");
  await page.getByLabel("Difficulty").selectOption("advanced");
  await page.locator('[name="compatibility_title"]').fill("Fit");
  await page.locator('[name="compatibility_text"]').fill("Compatibility detail");
  await page.locator('[name="compatibility_example"]').fill("Example detail");
  assert.equal(await page.locator('[name="compatibility_image_path"]').inputValue(), earlyUploadedPath);
  await page.locator('[name="compatibility_image_alt"]').fill("Valve comparison");
  await page.locator('[name="compatibility_image_caption"]').fill("Valve types");
  await page.getByRole("button", { name: "Add supply" }).click();
  await page.getByRole("button", { name: "Add supply" }).click();
  await page.locator('[name="supplies.0.name"]').fill("First");
  await page.locator('[name="supplies.0.quantity_note"]').fill("One");
  await page.locator('[name="supplies.0.compatibility_note"]').fill("Fits this model");
  await page.locator('[name="supplies.1.name"]').fill("Second");
  await page.locator('[id="supplies.1.kind"]').selectOption("part");
  await page.locator('[name="supplies.1.quantity_note"]').fill("Two");
  await page.locator('[name="supplies.1.compatibility_note"]').fill("Fits another model");
  await page.getByRole("button", { name: "Move supply 2 up" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(
    await page.locator('[name="supplies.0.name"]').inputValue(),
    "Second",
  );
  await page.waitForFunction(() => document.activeElement?.getAttribute("name") === "supplies.0.name");
  await page.getByRole("button", { name: "Remove supply 2" }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("data-add") === "supplies");
  await page.getByRole("button", { name: "Add step" }).click();
  await page.locator('[name="steps.0.title"]').fill("First step");
  await page.locator('[name="steps.0.body"]').fill("Unfinished body");
  await page.locator('[name="steps.0.image_path"]').selectOption("/images/guides/valves.svg");
  await page.locator('[name="steps.0.image_alt"]').fill("Step image");
  await page.locator('[name="steps.0.image_caption"]').fill("Step caption");
  await page.locator('[name="steps.0.reference_url"]').fill("https://example.test/repair");
  await page.locator('[name="steps.0.reference_label"]').fill("Repair reference");
  await page.getByRole("button", { name: "Add check" }).click();
  await page.locator('[name="pre_ride_checks.0"]').fill("Check one");
  await page.locator('[name="help_text"]').fill("Ask a mechanic for help.");
  await page.locator('[name="help_url"]').fill("https://example.test/help");
  await page.locator('[name="help_link_label"]').fill("Get help");
  await page.locator('[name="source_url"]').fill("https://example.test/source");
  await page.locator('[name="source_label"]').fill("Source reference");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `overflow ${width}`,
    );
  }
  await page.getByRole("button", { name: "Save draft" }).dblclick();
  await page.waitForURL(/\/admin\/guides\/[\da-f-]+\/edit$/);
  guideId = page.url().split("/")[5];
  await page.waitForFunction(
    () => document.querySelector(".editor-toolbar-actions span")?.textContent?.trim() === "Saved",
    null,
    { timeout: 5000 },
  ).catch(async () => {
    const state = await page.evaluate(() => ({
      path: location.pathname,
      status: document.querySelector(".editor-toolbar-actions span")?.textContent?.trim() ?? "",
      message: document.querySelector(".form-message")?.textContent?.trim() ?? "",
      title: document.querySelector('[name="title"]')?.value ?? null,
    }));
    throw new Error(`Initial saved-form state: ${JSON.stringify(state)}`);
  });
  assert.equal(await page.getByLabel("URL slug").getAttribute("readonly"), "");
  await page.getByRole("button", { name: "Add step" }).click();
  const moveFirstStepDown = page.getByRole("button", { name: "Move step 1 down" });
  assert.equal(await moveFirstStepDown.isDisabled(), false);
  const uploadInput = page.locator("#steps-0-image_path-upload");
  const validImage = join(process.cwd(), "tests/fixtures/media-red.webp");
  mode("delay");
  await uploadInput.setInputFiles(validImage);
  await page.locator('.image-field [role="status"]').filter({ hasText: "Uploading image…" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Save draft" }).isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "Add step" }).isDisabled(), true);
  assert.equal(await moveFirstStepDown.isDisabled(), true);
  await page.getByText("Image uploaded. Add its alt text, then save the guide.", { exact: true }).waitFor();
  mode("normal");
  const uploadedPath = await page.locator('[name="steps.0.image_path"]').inputValue();
  assert.match(uploadedPath, new RegExp(`^/guide-media/${guideId}/[0-9a-f-]{36}\\.webp$`));
  uploadedObjects.push(uploadedPath.slice("/guide-media/".length));
  await page.waitForFunction((path) => [...document.images].some((image) => image.getAttribute("src") === path && image.naturalWidth > 0), uploadedPath);
  await moveFirstStepDown.click();
  assert.equal(await page.locator('[name="steps.0.image_path"]').inputValue(), "");
  assert.equal(await page.locator('[name="steps.1.image_path"]').inputValue(), uploadedPath);
  await page.getByRole("button", { name: "Move step 2 up" }).click();
  await page.getByRole("button", { name: "Remove step 2" }).click();
  assert.equal(await page.locator('[name="steps.0.image_path"]').inputValue(), uploadedPath);
  await page.locator('[name="steps.0.image_alt"]').fill("Uploaded repair image");
  await page.locator('[name="steps.0.image_caption"]').fill("A clear repair detail");
  await uploadInput.setInputFiles({ name: "unsupported.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg></svg>") });
  await page.getByText("Choose a JPEG, PNG, or WebP image.", { exact: true }).waitFor();
  assert.equal(await page.locator('[name="steps.0.image_path"]').inputValue(), uploadedPath);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("Draft saved.", { exact: true }).waitFor();
  await page.reload();
  assert.equal(
    await page.locator('[name="supplies.0.name"]').inputValue(),
    "Second",
  );
  assert.equal(
    await page.locator('[name="steps.0.body"]').inputValue(),
    "Unfinished body",
  );
  assert.equal(
    await page.locator('[name="pre_ride_checks.0"]').inputValue(),
    "Check one",
  );
  assert.equal(await page.locator('[name="summary"]').inputValue(), "Short repair summary");
  assert.equal(await page.locator('[name="introduction"]').inputValue(), "Repair introduction");
  assert.equal(await page.getByLabel("Difficulty").inputValue(), "advanced");
  assert.equal(await page.locator('[name="compatibility_title"]').inputValue(), "Fit");
  assert.equal(await page.locator('[name="compatibility_text"]').inputValue(), "Compatibility detail");
  assert.equal(await page.locator('[name="compatibility_example"]').inputValue(), "Example detail");
  assert.equal(await page.locator('[name="compatibility_image_path"]').inputValue(), earlyUploadedPath);
  assert.equal(await page.locator('[name="compatibility_image_alt"]').inputValue(), "Valve comparison");
  assert.equal(await page.locator('[name="compatibility_image_caption"]').inputValue(), "Valve types");
  assert.equal(await page.locator('[name="supplies.0.quantity_note"]').inputValue(), "Two");
  assert.equal(await page.locator('[id="supplies.0.kind"]').inputValue(), "part");
  assert.equal(await page.locator('[name="supplies.0.compatibility_note"]').inputValue(), "Fits another model");
  assert.equal(await page.locator('[name="steps.0.title"]').inputValue(), "First step");
  assert.equal(await page.locator('[name="steps.0.image_path"]').inputValue(), uploadedPath);
  assert.equal(await page.locator('[name="steps.0.image_alt"]').inputValue(), "Uploaded repair image");
  assert.equal(await page.locator('[name="steps.0.image_caption"]').inputValue(), "A clear repair detail");
  assert.equal(await page.locator('[name="steps.0.reference_url"]').inputValue(), "https://example.test/repair");
  assert.equal(await page.locator('[name="steps.0.reference_label"]').inputValue(), "Repair reference");
  assert.equal(await page.locator('[name="help_text"]').inputValue(), "Ask a mechanic for help.");
  assert.equal(await page.locator('[name="help_url"]').inputValue(), "https://example.test/help");
  assert.equal(await page.locator('[name="help_link_label"]').inputValue(), "Get help");
  assert.equal(await page.locator('[name="source_url"]').inputValue(), "https://example.test/source");
  assert.equal(await page.locator('[name="source_label"]').inputValue(), "Source reference");
  const guideSlug = query(`select slug from public.guides where id='${guideId}'`);
  await page.locator('[name="summary"]').fill("");
  await page.locator('[name="pre_ride_checks.0"]').fill("");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.locator('[name="summary"][aria-invalid="true"]').waitFor();
  assert.equal(await page.locator('[name="pre_ride_checks.0"][aria-invalid="true"]').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "summary");
  assert.equal(query(`select status || '|' || version from public.guides where id='${guideId}'`), "draft|2");
  await page.locator('[name="summary"]').fill("Short repair summary");
  await page.locator('[name="pre_ride_checks.0"]').fill("Check one");
  const conflictCreated = await admin.auth.admin.createUser({ email: conflictEmail, email_confirm: true });
  assert.ifError(conflictCreated.error);
  conflictUser = conflictCreated.data.user.id;
  sql(`insert into private.guide_editors (user_id) values ('${conflictUser}')`);
  conflictContext = await browser.newContext();
  const conflictPage = await conflictContext.newPage();
  await conflictPage.goto("http://127.0.0.1:45422/login");
  await conflictPage.getByLabel("Email address").fill(conflictEmail);
  await conflictPage.getByRole("button", { name: "Send code" }).click();
  await conflictPage.getByText("If this account can sign in", { exact: false }).waitFor();
  await conflictPage.getByLabel("Six-digit code").fill(await deliveredCode(conflictEmail));
  await conflictPage.getByRole("button", { name: "Sign in" }).click();
  await conflictPage.waitForURL("**/admin/guides");
  await conflictPage.goto(`http://127.0.0.1:45422/admin/guides/${guideId}/edit`);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Guide published. The public guide now shows these saved changes.").waitFor();
  assert.equal(query(`select status || '|' || version from public.guides where id='${guideId}'`), "published|3");
  for (const path of [earlyUploadedPath, uploadedPath]) assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${path}`)).status(), 200);
  let publicResponse = await anonymousContext.request.get(`http://127.0.0.1:45422/guides/${guideSlug}`);
  assert.equal(publicResponse.status(), 200);
  const publicTitle = `ED05 ${tag}`;
  assert.ok((await publicResponse.text()).includes(publicTitle));
  await page.getByLabel("Title", { exact: true }).first().fill(`ED08 published ${tag}`);
  mode("normal");
  await page.locator("#steps-0-image_path-upload").setInputFiles(join(process.cwd(), "tests/fixtures/media-white.webp"));
  await page.getByText("Image uploaded. Add its alt text, then save the guide.", { exact: true }).waitFor();
  const replacementPath = await page.locator('[name="steps.0.image_path"]').inputValue();
  uploadedObjects.push(replacementPath.slice("/guide-media/".length));
  assert.notEqual(replacementPath, uploadedPath);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${uploadedPath}`)).status(), 200);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${replacementPath}`)).status(), 404);
  await page.locator('[name="steps.0.image_alt"]').fill("Replacement repair image");
  await page.locator('[name="steps.0.image_caption"]').fill("Replacement detail");
  publicResponse = await anonymousContext.request.get(`http://127.0.0.1:45422/guides/${guideSlug}`);
  assert.ok((await publicResponse.text()).includes(publicTitle));
  assert.ok(!(await publicResponse.text()).includes(`ED08 published ${tag}`));
  await page.getByRole("button", { name: "Publish changes" }).click();
  await page.getByText("Guide published. The public guide now shows these saved changes.").waitFor();
  const committedTitle = `ED08 published ${tag}`;
  assert.equal(query(`select title || '|' || status || '|' || version from public.guides where id='${guideId}'`), `${committedTitle}|published|4`);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${uploadedPath}`)).status(), 404);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${replacementPath}`)).status(), 200);
  await conflictPage.getByLabel("Title", { exact: true }).first().fill(`ED08 stale ${tag}`);
  await conflictPage.getByRole("button", { name: "Publish", exact: true }).click();
  await conflictPage.getByText("This guide changed or a previous save may have completed.", { exact: false }).waitFor();
  assert.equal(await conflictPage.getByLabel("Title", { exact: true }).first().inputValue(), `ED08 stale ${tag}`);
  assert.equal(query(`select title || '|' || version from public.guides where id='${guideId}'`), `${committedTitle}|4`);
  await page.locator('[name="introduction"]').fill("Unsaved local edits retained through unpublish.");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Unpublish" }).click();
  await page.getByText("Guide unpublished. Your unsaved form changes are still here.").waitFor();
  assert.equal(query(`select status || '|' || version from public.guides where id='${guideId}'`), "draft|5");
  assert.equal(await page.locator('[name="introduction"]').inputValue(), "Unsaved local edits retained through unpublish.");
  assert.equal(await page.locator(".editor-toolbar-actions span").innerText(), "Unsaved changes");
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422/guides/${guideSlug}`)).status(), 404);
  for (const path of [earlyUploadedPath, uploadedPath, replacementPath]) assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${path}`)).status(), 404);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422/_next/image?url=${encodeURIComponent(replacementPath)}&w=640&q=75`)).status(), 404);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText("Guide published. The public guide now shows these saved changes.").waitFor();
  assert.equal(query(`select status || '|' || version || '|' || slug from public.guides where id='${guideId}'`), `published|6|${guideSlug}`);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422/guides/${guideSlug}`)).status(), 200);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${replacementPath}`)).status(), 200);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Unpublish" }).click();
  await page.getByText("Guide unpublished. Your unsaved form changes are still here.").waitFor();
  assert.equal(query(`select status || '|' || version from public.guides where id='${guideId}'`), "draft|7");
  for (const path of [earlyUploadedPath, uploadedPath, replacementPath]) assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422${path}`)).status(), 404);
  assert.equal((await anonymousContext.request.get(`http://127.0.0.1:45422/_next/image?url=${encodeURIComponent(replacementPath)}&w=640&q=75`)).status(), 404);
  await conflictContext.close();
  const savedGuide = () => query(`select jsonb_build_object('guide',to_jsonb(g),'supplies',(select jsonb_agg(to_jsonb(s) order by position) from public.guide_supplies s where guide_id=g.id),'steps',(select jsonb_agg(to_jsonb(s) order by position) from public.guide_steps s where guide_id=g.id))::text from public.guides g where id='${guideId}'`);
  const beforePreview = savedGuide();
  await page.getByLabel("Title", { exact: true }).first().fill(`Preview ${tag}`);
  await page.locator('[name="introduction"]').fill("Unsaved introduction for preview.");
  await page.locator('[name="compatibility_image_alt"]').fill("Unsaved valve alt text");
  await page.getByRole("button", { name: "Add supply" }).click();
  await page.locator('[name="supplies.1.name"]').fill("Preview order");
  await page.getByRole("button", { name: "Move supply 2 up" }).click();
  await page.locator('[name="steps.0.body"]').fill("Unsaved step body.");
  await page.locator('[name="help_url"]').fill("javascript:alert(1)");
  const unsafeImage = "javascript:alert(2)";
  await page.locator('[name="steps.0.image_path"]').evaluate((select, value) => select.add(new Option(value, value)), unsafeImage);
  await page.locator('[name="steps.0.image_path"]').selectOption(unsafeImage);
  await page.getByRole("button", { name: "Add step" }).click();
  await page.getByRole("button", { name: "Preview" }).click();
  assert.equal(await page.getByRole("heading", { name: `Preview ${tag}`, level: 1 }).count(), 1);
  assert.equal(await page.locator(".guide-introduction").innerText(), "Unsaved introduction for preview.");
  assert.equal(await page.locator(".guide-content").getByText("Unsaved step body.").count(), 1);
  assert.deepEqual(await page.locator("#prep .checklist li").allInnerTexts(), ["Preview order", "Second\nTwo\nFits another model"]);
  assert.equal(await page.locator('.guide-content img[alt="Unsaved valve alt text"]').count(), 1);
  assert.equal(await page.locator(".guide-content a[href^='javascript:']").count(), 0);
  assert.equal(await page.locator(".guide-content img[src^='javascript:']").count(), 0);
  assert.equal(await page.locator("#steps .steps li").count(), 1);
  assert.equal(await page.locator(".guide-nav a[href='#help']").count(), 1);
  assert.equal(await page.locator(".preview-issues").count(), 1);
  assert.match(await page.locator(".preview-issues").innerText(), /Help URL:/);
  assert.match(await page.locator(".preview-issues").innerText(), /Step 1 diagram:/);
  assert.doesNotMatch(await page.locator(".preview-issues").innerText(), /steps\.0|help_url/);
  assert.match(await page.locator(".guide-preview > .form-message").innerText(), /Only published guides are visible/);
  const previewPosts = actionResponses.length;
  const previewCheckbox = page.locator("#prep .checklist input").first();
  await previewCheckbox.focus();
  await page.keyboard.press("Enter");
  assert.equal(await previewCheckbox.isChecked(), false);
  await page.keyboard.press("Space");
  assert.equal(await previewCheckbox.isChecked(), true);
  await page.waitForTimeout(150);
  assert.equal(actionResponses.length, previewPosts, "preview checkbox keyboard input submitted the editor form");
  assert.equal(savedGuide(), beforePreview, "preview checkbox keyboard input changed the saved guide");
  await page.getByRole("button", { name: "Edit" }).click();
  assert.equal(await page.getByLabel("Title", { exact: true }).first().inputValue(), `Preview ${tag}`);
  assert.equal(await page.locator('[name="introduction"]').inputValue(), "Unsaved introduction for preview.");
  assert.equal(await page.locator('[name="compatibility_image_alt"]').inputValue(), "Unsaved valve alt text");
  assert.equal(await page.locator('[name="supplies.0.name"]').inputValue(), "Preview order");
  assert.equal(await page.locator('[name="supplies.1.name"]').inputValue(), "Second");
  assert.equal(await page.locator('[name="steps.0.body"]').inputValue(), "Unsaved step body.");
  assert.equal(await page.locator('[name="help_url"]').inputValue(), "javascript:alert(1)");
  assert.equal(await page.locator('[name="steps.0.image_path"]').inputValue(), unsafeImage);
  assert.equal(await page.locator('[name="steps.1.title"]').count(), 1);
  assert.equal(savedGuide(), beforePreview, "preview changed the saved guide");
  await page.getByLabel("Title", { exact: true }).first().fill("Source-only preview");
  await page.locator('[name="introduction"]').fill("");
  for (const name of ["compatibility_title", "compatibility_text", "compatibility_example", "compatibility_image_alt", "compatibility_image_caption", "help_text", "help_url", "help_link_label"]) await page.locator(`[name="${name}"]`).fill("");
  await page.locator('[name="compatibility_image_path"]').selectOption("");
  for (const name of ["supplies.0.name", "supplies.0.quantity_note", "supplies.0.compatibility_note", "supplies.1.name", "supplies.1.quantity_note", "supplies.1.compatibility_note", "steps.0.title", "steps.0.body", "steps.0.image_alt", "steps.0.image_caption", "steps.0.reference_url", "steps.0.reference_label", "steps.1.title", "steps.1.body", "pre_ride_checks.0"]) await page.locator(`[name="${name}"]`).fill("");
  await page.locator('[name="steps.0.image_path"]').selectOption("");
  await page.locator('[name="steps.1.image_path"]').selectOption("");
  await page.getByRole("button", { name: "Preview" }).click();
  assert.equal(await page.locator(".guide-source a").innerText(), "Source reference");
  assert.equal(await page.locator(".guide-nav").count(), 0);
  assert.equal(await page.locator(".guide-content section, .guide-content aside").count(), 0);
  await page.getByRole("button", { name: "Edit" }).click();
  assert.equal(await page.locator('[name="source_url"]').inputValue(), "https://example.test/source");
  assert.equal(await page.locator('[name="source_label"]').inputValue(), "Source reference");
  assert.equal(savedGuide(), beforePreview, "source-only preview changed the saved guide");
  await page.reload();
  assert.equal(await page.locator('[name="supplies.0.name"]').inputValue(), "Second");
  assert.equal(await page.locator('[name="steps.0.body"]').inputValue(), "Unfinished body");
  await page.locator('[name="help_url"]').fill("https://example.test/help");
  assert.equal(
    query(`select count(*) from public.guides where slug='ed05-${tag}'`),
    "1",
  );
  await page.getByLabel("Summary").fill("Retain this");
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await page.getByLabel("Summary").inputValue(), "Retain this");
  let beforeUnload = false;
  page.once("dialog", async (d) => {
    beforeUnload = d.type() === "beforeunload";
    await d.dismiss();
  });
  await page.reload().catch(() => {});
  assert.ok(beforeUnload);
  assert.equal(await page.getByLabel("Summary").inputValue(), "Retain this");
  mode("fail");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForFunction(() => document.querySelector(".form-message")?.textContent !== "Saving…");
  assert.equal(await page.getByLabel("Summary").inputValue(), "Retain this");
  assert.ok(
    !(await page.locator(".form-message").innerText()).includes("Draft saved"),
  );
  mode("normal");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("Draft saved.").waitFor();
  await page.reload();
  assert.equal(await page.getByLabel("Summary").inputValue(), "Retain this");
  assert.equal(
    (
      await page.goto("http://127.0.0.1:45422/admin/guides/not-a-uuid/edit")
    ).status(),
    404,
  );
  assert.equal(
    (
      await page.goto(
        `http://127.0.0.1:45422/admin/guides/${randomUUID()}/edit`,
      )
    ).status(),
    404,
  );
  mode("fail-guides");
  const failed = await page.goto(
    `http://127.0.0.1:45422/admin/guides/${guideId}/edit`,
  );
  assert.notEqual(failed.status(), 404);
  await page.getByRole("button", { name: "Try again" }).waitFor();
  mode("normal");
  await page.goto("http://127.0.0.1:45422/admin/guides/new");
  await page.getByLabel("Title", { exact: true }).first().fill(`ED05 ${tag}`);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("This slug is already in use.").waitFor();
  await page.waitForFunction(() => document.activeElement?.id === "slug");
  assert.equal(
    await page.getByLabel("Title", { exact: true }).first().inputValue(),
    `ED05 ${tag}`,
  );
  await page.getByLabel("URL slug").fill(`ed05-${tag}-unique`);
  await page.getByLabel("Title", { exact: true }).first().fill("Changed title");
  retryGuideId = await page.locator("form[data-guide-id]").getAttribute("data-guide-id");
  assert.ok(retryGuideId, "missing stable new-guide identity");
  assert.equal(
    await page.getByLabel("URL slug").inputValue(),
    `ed05-${tag}-unique`,
  );
  const [freshCookie] = (await page.context().cookies()).filter((cookie) =>
    cookie.name.endsWith("auth-token"),
  );
  assert.ok(freshCookie, "missing editor session before refresh test");
  await page.context().addCookies([expiredSession(freshCookie).cookie]);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(`**/admin/guides/${retryGuideId}/edit`);
  assert.equal(
    query(`select title || '|' || slug || '|' || status from public.guides where id='${retryGuideId}'`),
    `Changed title|ed05-${tag}-unique|draft`,
  );
  await page.getByText("Saved", { exact: true }).waitFor();
  await page.getByLabel("Title", { exact: true }).first().fill("Retain after revocation");
  sql(`update private.guide_editors set enabled=false where user_id='${user}'`);
  await page.getByRole("button", { name: "Save draft" }).click();
  await page
    .getByText("Your editor session is no longer available.", { exact: false })
    .waitFor();
  assert.equal(
    await page.getByLabel("Title", { exact: true }).first().inputValue(),
    "Retain after revocation",
  );
  await page.locator("#compatibility_image_path-upload").setInputFiles(join(process.cwd(), "tests/fixtures/media-white.webp"));
  await page.getByText("Your editor session is no longer available. The guide form is still here.", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Title", { exact: true }).first().inputValue(), "Retain after revocation");
  assert.equal(await page.locator('[name="compatibility_image_path"]').inputValue(), "");
  assert.equal(await page.evaluate(async (path) => (await fetch(path)).status, uploadedPath), 404);
  sql(`update private.guide_editors set enabled=true where user_id='${user}'`);
  const [authCookie] = (await page.context().cookies()).filter((cookie) =>
    cookie.name.endsWith("auth-token"),
  );
  assert.ok(authCookie, "missing disposable editor session");
  await page.getByLabel("Title", { exact: true }).first().fill("Retain after expiry");
  const expired = expiredSession(authCookie);
  const revoked = await admin.auth.admin.signOut(expired.accessToken, "global");
  if (revoked.error)
    throw new Error("Unable to expire the disposable browser session.");
  await page.context().addCookies([expired.cookie]);
  await page.getByRole("button", { name: "Save draft" }).click();
  let settled = false;
  try {
    await page.waitForFunction(() => {
      const message = document.querySelector(".form-message")?.textContent?.trim() ?? "";
      return message.length > 0 && message !== "Saving…";
    }, null, { timeout: 8000 });
    settled = true;
  } catch {}
  const expiredState = await page.evaluate(() => ({
    path: location.pathname,
    message: document.querySelector(".form-message")?.textContent?.trim() ?? "",
    title: document.querySelector('[name="title"]')?.value ?? null,
  }));
  if (!settled)
    throw new Error(`Expired-session save stayed pending: ${JSON.stringify({ expiredState, actionResponses, requests: readFileSync(join(process.env.CUBIKE_TEST_DIR, "requests"), "utf8").split("\n").slice(-10) })}`);
  const expiredOutcome = await page.locator(".form-message").innerText();
  if (
    !expiredOutcome.includes("Your editor session is no longer available.") &&
    !expiredOutcome.includes("The save could not be confirmed.")
  )
    throw new Error(`Expired-session save outcome: ${expiredOutcome}`);
  assert.equal(
    await page.getByLabel("Title", { exact: true }).first().inputValue(),
    "Retain after expiry",
  );
  await page.locator("#compatibility_image_path-upload").setInputFiles(join(process.cwd(), "tests/fixtures/media-white.webp"));
  await page.getByText("Your editor session is no longer available. The guide form is still here.", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Title", { exact: true }).first().inputValue(), "Retain after expiry");
  assert.equal(await page.locator('[name="compatibility_image_path"]').inputValue(), "");
  const recovery = await admin.auth.admin.createUser({
    email: recoveryEmail,
    email_confirm: true,
  });
  assert.ifError(recovery.error);
  recoveryUser = recovery.data.user.id;
  sql(`insert into private.guide_editors (user_id) values ('${recoveryUser}')`);
  const [loginPage] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("link", { name: "Sign in again in another tab" }).click(),
  ]);
  await loginPage.waitForURL("**/login");
  await loginPage.getByLabel("Email address").fill(recoveryEmail);
  await loginPage.getByRole("button", { name: "Send code" }).click();
  await loginPage
    .getByText("If this account can sign in", { exact: false })
    .waitFor();
  await loginPage
    .getByLabel("Six-digit code")
    .fill(await deliveredCode(recoveryEmail));
  await loginPage.getByRole("button", { name: "Sign in" }).click();
  await loginPage.waitForURL("**/admin/guides");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("Saved", { exact: true }).waitFor();
  assert.equal(
    query(`select title || '|' || slug || '|' || status || '|' || version from public.guides where id='${retryGuideId}'`),
    `Retain after expiry|ed05-${tag}-unique|draft|2`,
  );
  assert.equal(
    await page.getByLabel("Title", { exact: true }).first().inputValue(),
    "Retain after expiry",
  );
  const rowLimits = [
    {
      add: "Add supply",
      rowSelector: '[name^="supplies."][name$=".name"]',
      current: await page.locator('[name^="supplies."][name$=".name"]').count(),
      target: 31,
      errorId: "supplies-error",
      error: "Maximum 30 rows.",
      remove: "Remove supply 1",
    },
    {
      add: "Add step",
      rowSelector: '[name^="steps."][name$=".image_path"]',
      current: await page.locator('[name^="steps."][name$=".image_path"]').count(),
      target: 31,
      errorId: "steps-error",
      error: "Maximum 30 rows.",
      remove: "Remove step 1",
    },
    {
      add: "Add check",
      rowSelector: '[name^="pre_ride_checks."]',
      current: await page.locator('[name^="pre_ride_checks."]').count(),
      target: 21,
      errorId: "checks-error",
      error: "Maximum 20 rows.",
      remove: "Remove check 1",
    },
  ];
  for (const group of rowLimits) {
    for (let index = group.current; index < group.target; index++)
      await page.getByRole("button", { name: group.add }).click();
    await page.getByRole("button", { name: "Save draft" }).click();
    const error = page.locator(`#${group.errorId}`);
    await error.waitFor();
    assert.equal(await error.innerText(), group.error);
    assert.equal(await page.locator(group.rowSelector).count(), group.target);
    assert.equal(
      await page.getByRole("button", { name: group.remove, exact: true }).getAttribute("aria-describedby"),
      group.errorId,
    );
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
      group.remove,
    );
    await page.getByRole("button", { name: group.remove, exact: true }).click();
    await page.getByRole("button", { name: "Save draft" }).click();
    await page.getByText("Draft saved.", { exact: true }).waitFor();
    assert.equal(await page.locator(group.rowSelector).count(), group.target - 1);
  }
  const oversizedText = "x".repeat(530000);
  await page.locator('[name="compatibility_text"]').fill(oversizedText);
  await page.getByRole("button", { name: "Save draft" }).click();
  const documentError = page.locator("#form-error-document");
  await documentError.waitFor();
  assert.equal(
    await documentError.innerText(),
    "This guide is larger than 512 KiB. Shorten some text and save again.",
  );
  assert.equal(await page.locator("#form-error-summary").getAttribute("role"), "alert");
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "form-error-summary",
  );
  assert.equal(
    (await page.locator('[name="compatibility_text"]').inputValue()).length,
    oversizedText.length,
  );
  await page.locator('[name="compatibility_text"]').fill("Short size correction");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("Draft saved.", { exact: true }).waitFor();
  assert.equal(
    query(`select title || '|' || slug || '|' || status || '|' || version || '|' || (select count(*) from public.guide_supplies where guide_id=guides.id) || '|' || (select count(*) from public.guide_steps where guide_id=guides.id) || '|' || cardinality(pre_ride_checks) from public.guides where id='${retryGuideId}'`),
    `Retain after expiry|ed05-${tag}-unique|draft|6|30|30|20`,
  );
  await page.locator('[name="summary"]').fill("Committed before response drop");
  mode("commit-drop");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("The save could not be confirmed.", { exact: false }).waitFor();
  assert.equal(await page.locator('[name="summary"]').inputValue(), "Committed before response drop");
  assert.equal(query(`select version || '|' || summary from public.guides where id='${retryGuideId}'`), "7|Committed before response drop");
  assert.doesNotMatch(await page.locator(".form-message").innerText(), /Draft saved/);
  mode("normal");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.getByText("This guide changed or a previous save may have completed.", { exact: false }).waitFor();
  const [savedPage] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("link", { name: "Open saved guide" }).click(),
  ]);
  await savedPage.waitForURL(`**/admin/guides/${retryGuideId}/edit`);
  assert.equal(await savedPage.locator('[name="summary"]').inputValue(), "Committed before response drop");
  assert.equal(await page.locator('[name="summary"]').inputValue(), "Committed before response drop");
  await savedPage.close();
  console.log(
    "PASS: editor login, uploaded-image publication lifecycle, stale editor conflict, lost-response recovery, draft fields, row limits, keyboard controls, failed-save recovery, auth boundaries, routes and four widths",
  );
} finally {
  mode("normal");
  if (browser) await browser.close();
  if (uploadedObjects.length) await admin.storage.from("guide-media").remove(uploadedObjects);
  if (guideId) sql(`delete from public.guides where id='${guideId}'`);
  if (retryGuideId) sql(`delete from public.guides where id='${retryGuideId}'`);
  if (user) await admin.auth.admin.deleteUser(user);
  if (recoveryUser) await admin.auth.admin.deleteUser(recoveryUser);
  if (conflictUser) await admin.auth.admin.deleteUser(conflictUser);
  await clearMail(email);
  await clearMail(recoveryEmail);
  await clearMail(conflictEmail);
}
