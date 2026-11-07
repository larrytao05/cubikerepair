import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clean, ids, setup, slug, sql, tag } from './support.mjs';
const mode = value => writeFileSync(join(process.env.CUBIKE_TEST_DIR, 'mode'), value);
const requests = join(process.env.CUBIKE_TEST_DIR, 'requests');

test.beforeAll(setup);
test.afterAll(() => { mode('normal'); clean(); });
test.afterEach(() => mode('normal'));

test('browse, detail, anchors, checkboxes, reload and fresh content', async ({ page }) => {
  await page.goto('/guides?q=flat');
  await page.getByRole('link', { name: /Fix a flat tire/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fix a flat tire');
  await page.getByRole('link', { name: 'Repair steps' }).click();
  await expect(page).toHaveURL(/#steps$/);
  const box = page.getByRole('checkbox').first();
  await box.check();
  await page.reload();
  await expect(box).not.toBeChecked();
  await page.goto(`/guides/${slug(0)}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`DB08 ${tag} fixture 00`);
  sql(`update public.guides set introduction='Updated without rebuilding' where id='${ids[0]}'`);
  await page.reload();
  await expect(page.getByText('Updated without rebuilding')).toBeVisible();
});

test('missing and draft routes return 404 to browser and crawler', async ({ page, request }) => {
  for (const missingSlug of [slug(25), 'no-such-db08']) {
    expect((await page.goto(`/guides/${missingSlug}`)).status()).toBe(404);
    expect((await request.get(`/guides/${missingSlug}`, { headers: { 'user-agent': 'Googlebot' } })).status()).toBe(404);
  }
});

test('search works without JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/guides');
  await page.getByRole('searchbox').fill('flat');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('link', { name: /Fix a flat tire/ })).toBeVisible();
  await context.close();
});

test('dirty search clear, Back and Forward follow URL state', async ({ page }) => {
  await page.goto('/guides?q=flat');
  await page.getByRole('searchbox').fill('dirty');
  await page.getByRole('link', { name: /Clear search/ }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('flat');
  await page.goForward();
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

for (const width of [320, 390, 768, 1440]) test(`navigation feedback and layout at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/guides/fix-a-flat-tire');
  mode('delay');
  await page.getByRole('link', { name: /All repairs/ }).click();
  await expect(page.getByText('Loading repair guides…')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bike repair guides' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('list and card detail recover from outage through keyboard retry', async ({ page }) => {
  await page.goto('/guides');
  mode('fail');
  await page.getByRole('link', { name: `DB08 ${tag} fixture 00 Fixture summary beginner Open guide` }).click();
  await expect(page.getByRole('heading', { name: 'Couldn’t load repair guides' })).toBeVisible({ timeout: 20000 });
  mode('normal');
  await page.getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: `DB08 ${tag} fixture 00` })).toBeVisible();
  mode('fail');
  await page.goto('/guides');
  await expect(page.getByRole('heading', { name: 'Couldn’t load repair guides' })).toBeVisible({ timeout: 20000 });
  mode('normal');
  await page.getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Bike repair guides' })).toBeVisible();
});

test('one detail request shares one nested database read', async ({ request }) => {
  writeFileSync(requests, '');
  expect((await request.get(`/guides/${slug(0)}`)).status()).toBe(200);
  const lines = readFileSync(requests, 'utf8').trim().split('\n').filter(line => line.includes('/rest/v1/guides?'));
  expect(lines).toHaveLength(1);
  expect(decodeURIComponent(lines[0])).toContain('guide_supplies(*)');
  expect((await request.get(`/guides/${slug(0)}`)).status()).toBe(200);
  expect(readFileSync(requests, 'utf8').trim().split('\n').filter(line => line.includes('/rest/v1/guides?'))).toHaveLength(2);
});

test('long supported title fits the mobile detail page', async ({ page }) => {
  sql(`update public.guides set title=repeat('W',80) where id='${ids[1]}'`);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`/guides/${slug(1)}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('a truly empty published catalog has its own message', async ({ page }) => {
  clean();
  const seed = 'ed1b477a-63b6-4f86-833b-63ce37da5d01';
  const otherCount = Number(sql(`select count(*) from public.guides where status='published' and id <> '${seed}'`));
  if (otherCount !== 0) throw new Error('Empty catalog check requires no other published records; no user records were changed');
  const previous = sql(`select status from public.guides where id='${seed}'`);
  if (previous !== 'published') throw new Error('Expected published seed; no seed state changed');
  try {
    sql(`update public.guides set status='draft' where id='${seed}'`);
    await page.goto('/guides');
    await expect(page.getByText('No repair guides are available yet.')).toBeVisible();
    await page.goto('/guides?q=missing');
    await expect(page.getByText('No guides match your search.')).toBeVisible();
  } finally {
    sql(`update public.guides set status='published' where id='${seed}'`);
    setup();
  }
});


test('optional sections are absent and text is escaped', async ({ page }) => {
  sql(`update public.guides set introduction='<script>window.db08Injected=true</script>' where id='${ids[2]}'; update public.guide_steps set body='<b>Plain text</b>' where guide_id='${ids[2]}'`);
  await page.goto(`/guides/${slug(2)}`);
  await expect(page.getByText('<b>Plain text</b>')).toBeVisible();
  expect(await page.evaluate(() => window.db08Injected)).toBeUndefined();
  await expect(page.locator('.guide-content img')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Local help' })).toHaveCount(0);
});
