import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearMail, deliveredCode, localClient } from './auth-support.mjs';
import { sql } from './support.mjs';

test.use({ actionTimeout: 12_000 });

test('admin and visitor complete the directory workflow', async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const tag = randomUUID().slice(0, 8);
  const guideId = randomUUID();
  const emptyGuideId = randomUUID();
  const fallbackId = randomUUID();
  const untaggedId = randomUUID();
  const guideSlug = `rd08-${tag}`;
  const emptySlug = `rd08-empty-${tag}`;
  const guideTitle = `RD08 repair ${tag}`;
  const providerName = `RD08 provider ${tag}`;
  const fallbackName = `RD08 fallback ${tag}`;
  const untaggedName = `RD08 untagged ${tag}`;
  const email = `rd08-${tag}@example.test`;
  const admin = localClient(process.env.TEST_SERVICE_KEY);
  let userId;
  let providerId;
  let photoKey;
  const editor = await browser.newContext();
  const visitor = await browser.newContext();
  const noScript = await browser.newContext({ javaScriptEnabled: false });
  try {
    sql(`insert into public.guides (id,slug,title,summary,introduction,difficulty,status,pre_ride_checks) values
      ('${guideId}','${guideSlug}','${guideTitle}','Fixture summary','Fixture introduction','beginner','published',array['Check']),
      ('${emptyGuideId}','${emptySlug}','RD08 empty ${tag}','Fixture summary','Fixture introduction','beginner','published',array['Check']);
      insert into public.guide_supplies (guide_id, position, kind, name) values
      ('${guideId}', 1, 'tool', 'Fixture tool'), ('${emptyGuideId}', 1, 'tool', 'Fixture tool');
      insert into public.guide_steps (guide_id, position, title, body) values
      ('${guideId}', 1, 'Fixture step', 'Fixture instructions'), ('${emptyGuideId}', 1, 'Fixture step', 'Fixture instructions');
      insert into public.repair_providers (id,name,kind,street_address,city,state,zip,is_listed)
      values ('${fallbackId}','${fallbackName}','bike_shop','2 Fixture Street','Ithaca','NY','14850',true),
      ('${untaggedId}','${untaggedName}','fixed_location_program','3 Fixture Street','Ithaca','NY','14850',true);
      insert into public.repair_provider_services (provider_id,service_guide_id) values ('${fallbackId}','${guideId}');`);
    const created = await admin.auth.admin.createUser({ email, email_confirm: true });
    expect(created.error).toBeNull();
    userId = created.data.user.id;
    sql(`insert into private.guide_editors (user_id) values ('${userId}');`);

    const page = await editor.newPage();
    await page.goto('http://127.0.0.1:45422/login');
    await page.getByLabel('Email address').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByText('If this account can sign in', { exact: false }).waitFor();
    await page.getByLabel('Six-digit code').fill(await deliveredCode(email));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/admin/guides');
    await page.goto('http://127.0.0.1:45422/admin/shops/new');
    await page.getByLabel('Name', { exact: true }).fill(providerName);
    await page.getByLabel('Type', { exact: true }).selectOption('bike_shop');
    await page.getByLabel('Street address').fill('1 Fixture Street');
    await page.getByLabel('City', { exact: true }).fill('Ithaca');
    await page.getByLabel('State', { exact: true }).fill('NY');
    await page.getByLabel('ZIP', { exact: true }).fill('14850');
    await page.getByLabel(guideTitle, { exact: true }).check();
    await page.getByRole('button', { name: 'Save provider' }).click();
    await expect(page).toHaveURL(/\/admin\/shops\/[\da-f-]+\/edit/);
    providerId = new URL(page.url()).pathname.split('/')[3];
    await page.reload();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(providerName);
    await expect(page.getByLabel(guideTitle, { exact: true })).toBeChecked();
    const publicPage = await visitor.newPage();
    await publicPage.goto('http://127.0.0.1:45422/admin/shops');
    await expect(publicPage).toHaveURL(/\/login/);
    await publicPage.goto(`http://127.0.0.1:45422/shops?service=${guideSlug}`);
    await expect(publicPage.getByRole('heading', { name: providerName })).toHaveCount(0);

    await page.locator('#provider-photo-upload').setInputFiles(join(process.cwd(), 'tests/fixtures/media-white.webp'));
    await expect(page.locator('#provider-photo-alt')).toBeVisible();
    await page.getByLabel('Photo alt text').fill('x'.repeat(4001));
    await page.getByRole('button', { name: 'Save provider' }).click();
    await expect(page.getByLabel('Photo alt text')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Value is too long.', { exact: true })).toBeVisible();
    await page.getByLabel('Photo alt text').fill('Fixture bicycle workshop');
    await page.getByRole('button', { name: 'Save provider' }).click();
    await expect(page.getByText('Provider saved.', { exact: true })).toBeVisible();
    await page.reload();
    photoKey = sql(`select substring(photo_path from length('/provider-media/') + 1) from public.repair_providers where id='${providerId}';`);
    expect(photoKey).toMatch(new RegExp(`^${providerId}/[0-9a-f-]+\\.webp$`));
    const photoUrl = `http://127.0.0.1:45422/provider-media/${photoKey}`;
    expect((await editor.request.get(photoUrl)).status()).toBe(200);
    expect((await visitor.request.get(photoUrl)).status()).toBe(404);
    await page.getByRole('button', { name: 'List provider' }).click();
    await expect(page.getByText('Provider listed.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Hide provider' })).toBeVisible();
    const photoResponse = await visitor.request.get(photoUrl);
    expect(photoResponse.status()).toBe(200);
    expect(photoResponse.headers()['content-type']).toBe('image/webp');

    for (const width of [320, 1440]) {
      await publicPage.setViewportSize({ width, height: 900 });
      await publicPage.goto(`http://127.0.0.1:45422/guides/${guideSlug}`);
      await publicPage.getByRole('link', { name: 'Find someone to fix it' }).click();
      await expect(publicPage).toHaveURL(new RegExp(`/shops\\?service=${guideSlug}$`));
      await expect(publicPage.getByRole('heading', { name: providerName })).toBeVisible();
      await expect(publicPage.getByRole('heading', { name: fallbackName })).toBeVisible();
      const photo = publicPage.getByAltText('Fixture bicycle workshop');
      await expect(photo).toBeVisible();
      await expect.poll(() => photo.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
      await expect(publicPage.getByAltText('Provider photo unavailable').first()).toBeVisible();
      expect(await publicPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      await publicPage.screenshot({ path: testInfo.outputPath(`directory-${width}.png`), fullPage: true });
      const directions = await publicPage.getByRole('link', { name: `Get directions to ${providerName}` }).getAttribute('href');
      expect(new URL(directions).searchParams.get('destination')).toBe('1 Fixture Street, Ithaca, NY 14850');
      await publicPage.getByLabel(`RD08 empty ${tag}`, { exact: true }).check();
      await publicPage.getByRole('button', { name: 'Apply filter' }).click();
      await expect(publicPage.getByRole('heading', { name: 'No matching providers' })).toBeVisible();
    }
    await publicPage.route(photoUrl, route => route.abort());
    await publicPage.goto(`http://127.0.0.1:45422/shops?service=${guideSlug}`);
    const photoCard = publicPage.getByRole('article').filter({ has: publicPage.getByRole('heading', { name: providerName }) });
    await expect(photoCard.getByAltText('Provider photo unavailable')).toBeVisible();
    await publicPage.unroute(photoUrl);

    await page.getByLabel('Upload or replace photo').setInputFiles(join(process.cwd(), 'tests/fixtures/media-red.webp'));
    await expect(page.getByText('Photo uploaded. Add alt text and save the provider.', { exact: true })).toBeVisible();
    await page.getByLabel('Photo alt text').fill('Updated fixture workshop');
    await page.getByRole('button', { name: 'Save provider' }).click();
    await expect(page.getByText('Provider saved.', { exact: true })).toBeVisible();
    const replacementKey = sql(`select substring(photo_path from length('/provider-media/') + 1) from public.repair_providers where id='${providerId}';`);
    expect(replacementKey).not.toBe(photoKey);
    const replacementUrl = `http://127.0.0.1:45422/provider-media/${replacementKey}`;
    expect((await visitor.request.get(photoUrl)).status()).toBe(404);
    expect((await visitor.request.get(replacementUrl)).status()).toBe(200);

    await page.getByRole('button', { name: 'Remove photo' }).click();
    await page.getByRole('button', { name: 'Save provider' }).click();
    await expect(page.getByText('Provider saved.', { exact: true })).toBeVisible();
    expect((await visitor.request.get(replacementUrl)).status()).toBe(404);
    await publicPage.reload();
    await expect(photoCard.getByAltText('Provider photo unavailable')).toBeVisible();

    await page.getByLabel('Upload or replace photo').setInputFiles(join(process.cwd(), 'tests/fixtures/media-white.webp'));
    await expect(page.getByText('Photo uploaded. Add alt text and save the provider.', { exact: true })).toBeVisible();
    await page.getByLabel('Photo alt text').fill('Fixture workshop after removal');
    await page.getByRole('button', { name: 'Save provider' }).click();
    await expect(page.getByText('Provider saved.', { exact: true })).toBeVisible();
    photoKey = sql(`select substring(photo_path from length('/provider-media/') + 1) from public.repair_providers where id='${providerId}';`);
    const noScriptPage = await noScript.newPage();
    await noScriptPage.goto('http://127.0.0.1:45422/shops');
    await expect(noScriptPage.getByRole('heading', { name: untaggedName })).toBeVisible();
    await noScriptPage.getByLabel(guideTitle, { exact: true }).check();
    await noScriptPage.getByRole('button', { name: 'Apply filter' }).click();
    await expect(noScriptPage.getByRole('heading', { name: providerName })).toBeVisible();
    await expect(noScriptPage.getByRole('heading', { name: untaggedName })).toHaveCount(0);
    await publicPage.goto(`http://127.0.0.1:45422/shops?service=missing-${tag}`);
    await expect(publicPage.getByText('That repair filter is no longer available.', { exact: false })).toBeVisible();

    const guideEditorPage = await editor.newPage();
    await guideEditorPage.goto(`http://127.0.0.1:45422/admin/guides/${guideId}/edit`);
    guideEditorPage.once('dialog', dialog => dialog.accept());
    await guideEditorPage.getByRole('button', { name: 'Unpublish' }).click();
    await expect(guideEditorPage.getByText('Guide unpublished.', { exact: false })).toBeVisible();
    await publicPage.goto(`http://127.0.0.1:45422/shops?service=${guideSlug}`);
    await expect(publicPage.getByRole('heading', { name: providerName })).toBeVisible();
    await expect(publicPage.getByRole('radio', { name: guideTitle, exact: true })).toBeChecked();
    await expect(publicPage.getByRole('heading', { name: untaggedName })).toHaveCount(0);
    await expect(publicPage.getByRole('link', { name: 'View repair guide' })).toHaveCount(0);
    expect((await publicPage.goto(`http://127.0.0.1:45422/guides/${guideSlug}`)).status()).toBe(404);
    await page.getByRole('button', { name: 'Hide provider' }).click();
    await expect(page.getByText('Provider hidden.', { exact: true })).toBeVisible();
    await publicPage.goto(`http://127.0.0.1:45422/shops?service=${guideSlug}`);
    await expect(publicPage.getByRole('heading', { name: providerName })).toHaveCount(0);
    await expect(publicPage.getByRole('heading', { name: fallbackName })).toBeVisible();
    expect((await visitor.request.get(`http://127.0.0.1:45422/provider-media/${photoKey}`)).status()).toBe(404);
  } finally {
    await Promise.allSettled([editor.close(), visitor.close(), noScript.close()]);
    providerId ||= sql(`select id from public.repair_providers where name='${providerName}';`);
    if (providerId) {
      const objects = await admin.storage.from('provider-media').list(providerId);
      if (objects.error) throw objects.error;
      if (objects.data.length) {
        const removed = await admin.storage.from('provider-media').remove(objects.data.map(object => `${providerId}/${object.name}`));
        if (removed.error) throw removed.error;
      }
    }
    sql(`delete from public.repair_providers where id in ('${fallbackId}','${untaggedId}'${providerId ? `,'${providerId}'` : ''}); delete from public.guides where id in ('${guideId}','${emptyGuideId}');`);
    if (userId) await admin.auth.admin.deleteUser(userId);
    await clearMail(email);
  }
});

test('directory recovers from a database outage through keyboard retry', async ({ page }) => {
  const mode = join(process.env.CUBIKE_TEST_DIR, 'mode');
  try {
    writeFileSync(mode, 'fail');
    await page.goto('/shops');
    await expect(page.getByRole('heading', { name: 'Unable to load repair providers' })).toBeVisible({ timeout: 20_000 });
    writeFileSync(mode, 'normal');
    await page.getByRole('button', { name: 'Try again' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Find bike repair in Ithaca' })).toBeVisible();
  } finally {
    writeFileSync(mode, 'normal');
  }
});
