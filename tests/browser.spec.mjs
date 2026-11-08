import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { clean, ids, setup, slug, sql, tag } from './support.mjs';
const mode = value => writeFileSync(join(process.env.CUBIKE_TEST_DIR, 'mode'), value);
const requests = join(process.env.CUBIKE_TEST_DIR, 'requests');

async function uploadMedia(key, image) {
  return fetch(`${process.env.SUPABASE_URL}/storage/v1/object/guide-media/${key}`, {
    method: 'POST',
    headers: { apikey: process.env.TEST_SERVICE_KEY, Authorization: `Bearer ${process.env.TEST_SERVICE_KEY}`, 'Content-Type': 'image/webp', 'x-upsert': 'false' },
    body: image,
  });
}

async function removeMedia(keys) {
  return fetch(`${process.env.SUPABASE_URL}/storage/v1/object/guide-media`, {
    method: 'DELETE',
    headers: { apikey: process.env.TEST_SERVICE_KEY, Authorization: `Bearer ${process.env.TEST_SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: keys }),
  });
}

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

test('manual image optimizer requests cannot fetch canonical private media', async ({ request }) => {
  const path = '/guide-media/019a1111-2222-7333-8444-555555555555/019a6666-7777-7888-8999-aaaaaaaaaaaa.webp';
  const variants = [
    `/_next/image?url=${encodeURIComponent(path)}&w=640&q=75`,
    `/_next/image?url=${path}&w=640&q=75`,
    `/_next/image?url=${encodeURIComponent(path).replaceAll('%2F', '%2f')}&w=640&q=75`,
    `/_next/image?url=${encodeURIComponent('/guide-media/../guide-media/019a1111-2222-7333-8444-555555555555/019a6666-7777-7888-8999-aaaaaaaaaaaa.webp')}&w=640&q=75`,
  ];
  for (const variant of variants) expect((await request.get(variant)).status()).toBe(404);
});

test('published media is delivered privately and fresh checks revoke replaced and unpublished paths', async ({ request }) => {
  const guideId = randomUUID();
  const firstKey = `${guideId}/${randomUUID()}.webp`;
  const secondKey = `${guideId}/${randomUUID()}.webp`;
  const firstPath = `/guide-media/${firstKey}`;
  const secondPath = `/guide-media/${secondKey}`;
  const firstImage = readFileSync(new URL('./fixtures/media-red.webp', import.meta.url));
  const secondImage = readFileSync(new URL('./fixtures/media-white.webp', import.meta.url));
  try {
    for (const [key, image] of [[firstKey, firstImage], [secondKey, secondImage]]) {
      expect((await uploadMedia(key, image)).status).toBe(200);
    }
    sql(`insert into public.guides (id,slug,title,summary,introduction,difficulty,status,compatibility_image_path,compatibility_image_alt,pre_ride_checks)
      values ('${guideId}','media-${guideId}','Media fixture','A fixture','A fixture guide.','beginner','published','${firstPath}','Repair detail',array['Check']);`);
    const first = await request.get(firstPath);
    expect(first.status()).toBe(200);
    expect(first.headers()['content-type']).toContain('image/webp');
    expect(first.headers()['cache-control']).toContain('private, no-store');
    expect(first.headers()['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(Buffer.from(await first.body()), firstImage)).toBe(0);

    sql(`update public.guides set compatibility_image_path='${secondPath}', compatibility_image_alt='Replacement detail' where id='${guideId}';`);
    const replaced = await request.get(secondPath);
    expect(replaced.status()).toBe(200);
    expect(Buffer.compare(Buffer.from(await replaced.body()), secondImage)).toBe(0);
    expect((await request.get(firstPath)).status()).toBe(404);

    sql(`update public.guides set status='draft' where id='${guideId}';`);
    const unpublished = await request.get(secondPath);
    const unknown = await request.get(`/guide-media/${randomUUID()}/${randomUUID()}.webp`);
    expect(unpublished.status()).toBe(404);
    expect(unknown.status()).toBe(404);
    expect(await unpublished.body()).toHaveLength(0);
    expect(await unknown.body()).toHaveLength(0);
  } finally {
    await removeMedia([firstKey, secondKey]);
    sql(`delete from public.guides where id='${guideId}';`);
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

test('pagination history restores a dirty public search', async ({ page }) => {
  await page.goto(`/guides?q=DB08%20${tag}`);
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.getByRole('searchbox').fill('dirty');
  await page.goBack();
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue(`DB08 ${tag}`);
  await page.getByRole('searchbox').fill('dirty again');
  await page.goForward();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue(`DB08 ${tag}`);
});
