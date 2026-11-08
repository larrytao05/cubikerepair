import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { sql } from './support.mjs';

const appUrl = process.env.TEST_APP_URL;
const { createClient } = await import('@supabase/supabase-js');
const api = key => createClient(process.env.SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
const admin = api(process.env.TEST_SERVICE_KEY);
const guideId = randomUUID();
const suffix = guideId.replaceAll('-', '');
const userIds = [randomUUID(), randomUUID()];
const emails = userIds.map(id => `ed09-action-${id}@example.test`);
const password = `Test-${randomUUID()}!`;
const objectNames = new Set();
const contexts = [];
let browser;

function addSessionCookie(context, session) {
  return context.addCookies([{
    name: 'sb-127-auth-token',
    value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`,
    url: appUrl,
  }]);
}

function objectCount() {
  return Number(sql(`select count(*) from storage.objects where bucket_id='guide-media' and name like '${guideId}/%'`));
}

async function replayAction(context, capture, { fileSize = 0, paddingBytes = 0 } = {}) {
  const page = await context.newPage();
  try {
    await page.goto(`${appUrl}/guides`);
    return await page.evaluate(async ({ capture, fileSize, paddingBytes }) => {
      const form = new FormData();
      for (const entry of capture.entries) {
        if (entry.kind === 'file') form.append(entry.name, new File([fileSize ? new Uint8Array(fileSize) : new Uint8Array(entry.bytes)], entry.filename, { type: entry.type }));
        else form.append(entry.name, entry.value);
      }
      if (paddingBytes) form.append('padding', new File([new Uint8Array(paddingBytes)], 'padding.bin', { type: 'application/octet-stream' }));
      const headers = new Headers({ 'Next-Action': capture.actionId });
      if (capture.routerState) headers.set('Next-Router-State-Tree', capture.routerState);
      if (capture.nextUrl) headers.set('Next-Url', capture.nextUrl);
      if (capture.rsc) headers.set('Rsc', capture.rsc);
      if (capture.accept) headers.set('Accept', capture.accept);
      const response = await fetch(capture.url, { method: 'POST', headers, body: form, credentials: 'same-origin' });
      return { status: response.status, text: await response.text() };
    }, { capture, fileSize, paddingBytes });
  } finally {
    await page.close();
  }
}

async function main() {
  let testError;
  try {
    for (const [index, id] of userIds.entries()) {
      const created = await admin.auth.admin.createUser({
        id,
        email: emails[index],
        password,
        email_confirm: true,
        user_metadata: { role: 'editor', editor: true },
      });
      assert.ifError(created.error);
      if (index === 0) sql(`insert into private.guide_editors(user_id) values ('${id}')`);
    }

    const activeClient = api(process.env.TEST_PUBLIC_KEY);
    const ordinaryClient = api(process.env.TEST_PUBLIC_KEY);
    const [activeSignIn, ordinarySignIn] = await Promise.all([
      activeClient.auth.signInWithPassword({ email: emails[0], password }),
      ordinaryClient.auth.signInWithPassword({ email: emails[1], password }),
    ]);
    assert.ifError(activeSignIn.error);
    assert.ifError(ordinarySignIn.error);
    const saved = await activeClient.rpc('save_guide', {
      guide_id: guideId,
      expected_version: 0,
      document: {
        slug: `ed09-action-${suffix}`,
        title: 'Action boundary fixture',
        summary: 'A complete fixture.',
        introduction: 'A saved guide for image upload action tests.',
        difficulty: 'beginner',
        supplies: [{ key: 'tool', kind: 'tool', name: 'Tool' }],
        steps: [{ key: 'step', title: 'Step', body: 'Do the repair.' }],
        pre_ride_checks: ['Check the repair.'],
      },
      result_status: 'draft',
    });
    assert.equal(saved.data?.kind, 'saved');

    browser = await chromium.launch();
    const activeContext = await browser.newContext();
    const ordinaryContext = await browser.newContext();
    const anonymousContext = await browser.newContext();
    contexts.push(activeContext, ordinaryContext, anonymousContext);
    await addSessionCookie(activeContext, activeSignIn.data.session);
    await addSessionCookie(ordinaryContext, ordinarySignIn.data.session);
    const page = await activeContext.newPage();
    let capturedAction;
    const actionStatuses = [];
    await page.addInitScript(() => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (input, init = {}) => {
        const headers = new Headers(init.headers);
        if (headers.has('Next-Action') && init.body instanceof FormData) {
          const entries = [];
          for (const [name, value] of init.body.entries()) {
            if (value instanceof File) entries.push({ name, kind: 'file', filename: value.name, type: value.type, bytes: Array.from(new Uint8Array(await value.arrayBuffer())) });
            else entries.push({ name, kind: 'value', value });
          }
          window.__ed09CapturedAction = {
            url: typeof input === 'string' ? new URL(input, location.href).href : input.url,
            actionId: headers.get('Next-Action'),
            routerState: headers.get('Next-Router-State-Tree'),
            nextUrl: headers.get('Next-Url'),
            rsc: headers.get('Rsc'),
            accept: headers.get('Accept'),
            entries,
          };
        }
        return originalFetch(input, init);
      };
    });
    page.on('response', response => {
      if (response.request().headers()['next-action']) actionStatuses.push(response.status());
    });

    await page.goto(`${appUrl}/admin/guides/${guideId}/edit`);
    const upload = page.locator('#steps-0-image_path-upload');
    await upload.setInputFiles(join(process.cwd(), 'tests/fixtures/media-red.webp'));
    await page.getByText('Image uploaded. Add its alt text, then save the guide.', { exact: true }).waitFor();
    const imagePath = await page.locator('[name="steps.0.image_path"]').inputValue();
    assert.match(imagePath, new RegExp(`^/guide-media/${guideId}/[0-9a-f-]{36}\\.webp$`));
    objectNames.add(imagePath.slice('/guide-media/'.length));
    capturedAction = await page.evaluate(() => window.__ed09CapturedAction ?? null);
    assert.ok(capturedAction?.actionId, 'captured a Next Server Action header from the UI upload');
    assert.ok(capturedAction.entries.some(entry => entry.kind === 'value' && entry.value === guideId));
    assert.ok(capturedAction.entries.some(entry => entry.kind === 'file' && entry.type === 'image/webp' && entry.bytes.length > 0));
    assert.equal(objectCount(), 1, 'active editor upload created one private object');

    const activeReplay = await replayAction(activeContext, capturedAction);
    assert.equal(activeReplay.status, 200, 'captured upload payload is accepted for an active editor');
    assert.ok(activeReplay.text.includes('uploaded'), 'active replay returns the uploaded outcome');
    const replayedPath = activeReplay.text.match(new RegExp(`/guide-media/${guideId}/([0-9a-f-]{36}\\.webp)`));
    assert.ok(replayedPath, 'active replay returns a canonical guide media path');
    objectNames.add(`${guideId}/${replayedPath[1]}`);
    assert.equal(objectCount(), 2, 'valid active replay creates its own private object');

    for (const [role, context] of [['anonymous', anonymousContext], ['ordinary authenticated', ordinaryContext]]) {
      const response = await replayAction(context, capturedAction);
      assert.equal(response.status, 200, `${role} action request reached the Server Action`);
      assert.ok(response.text.includes('forbidden'), `${role} action result is forbidden`);
      assert.equal(objectCount(), 2, `${role} action creates no media object`);
    }

    const rawInputLimitResponse = await replayAction(activeContext, capturedAction, { fileSize: 2 * 1024 * 1024 + 1 });
    assert.equal(rawInputLimitResponse.status, 200, '2 MiB + 1 raw action reaches server-side validation');
    assert.ok(rawInputLimitResponse.text.includes('Choose an image up to 2 MiB.'));
    assert.equal(objectCount(), 2, 'server-side input-size validation creates no media object');

    const rawContext = await browser.newContext();
    contexts.push(rawContext);
    await addSessionCookie(rawContext, activeSignIn.data.session);
    const rawOverLimitResponse = await replayAction(rawContext, capturedAction, { paddingBytes: 3 * 1024 * 1024 + 1 });
    assert.ok(rawOverLimitResponse.status >= 400, 'framework rejects the raw action request above its configured body limit');
    assert.equal(objectCount(), 2, 'raw framework size rejection creates no media object');

    await page.locator('[name="steps.0.image_alt"]').fill('Keep this alt text');
    await page.locator('[name="title"]').fill('Retain the form after a rejected upload');
    const actionCountBeforeClientLimit = actionStatuses.length;
    await upload.setInputFiles({ name: 'over-image-cap.webp', mimeType: 'image/webp', buffer: Buffer.alloc(2 * 1024 * 1024 + 1) });
    await page.getByText('Choose an image up to 2 MiB.', { exact: true }).waitFor();
    assert.equal(actionStatuses.length, actionCountBeforeClientLimit, 'client size preflight sends no Server Action request');
    assert.equal(await page.locator('[name="steps.0.image_path"]').inputValue(), imagePath);
    assert.equal(await page.locator('[name="steps.0.image_alt"]').inputValue(), 'Keep this alt text');
    assert.equal(await page.locator('#title').inputValue(), 'Retain the form after a rejected upload');
    assert.equal(objectCount(), 2, 'client size preflight creates no media object');

    sql(`update private.guide_editors set enabled=false where user_id='${userIds[0]}'`);
    const revokedContext = await browser.newContext();
    contexts.push(revokedContext);
    await addSessionCookie(revokedContext, activeSignIn.data.session);
    const revokedResponse = await replayAction(revokedContext, capturedAction);
    assert.equal(revokedResponse.status, 200, 'revoked action request reaches the Server Action');
    assert.ok(revokedResponse.text.includes('forbidden'), 'revoked active session receives forbidden from the same captured action');
    assert.equal(objectCount(), 2, 'revoked session creates no media object');
  } catch (error) {
    testError = error;
    throw error;
  } finally {
    const cleanupErrors = [];
    try {
      await Promise.all(contexts.map(context => context.close()));
    } catch (error) {
      cleanupErrors.push(error);
    }
    const ownedObjects = new Set(objectNames);
    try {
      const { data, error } = await admin.storage.from('guide-media').list(guideId, { limit: 1000 });
      if (error) cleanupErrors.push(error);
      else if (data.length >= 1000) cleanupErrors.push(new Error('Upload fixture object listing reached its limit.'));
      else for (const object of data) ownedObjects.add(`${guideId}/${object.name}`);
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      if (ownedObjects.size) {
        const { error } = await admin.storage.from('guide-media').remove([...ownedObjects]);
        if (error) cleanupErrors.push(error);
      }
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      const { data, error } = await admin.storage.from('guide-media').list(guideId, { limit: 1000 });
      if (error) cleanupErrors.push(error);
      else if (data.length) cleanupErrors.push(new Error('Upload fixture cleanup left media objects under its guide ID.'));
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      sql(`delete from public.guides where id='${guideId}'`);
    } catch (error) {
      cleanupErrors.push(error);
    }
    for (const id of userIds) {
      try {
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) cleanupErrors.push(error);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (cleanupErrors.length) throw new AggregateError(testError ? [testError, ...cleanupErrors] : cleanupErrors, 'Upload action fixture cleanup failed.');
  }
}

main().then(() => process.stdout.write('PASS: real upload action role and request-size boundaries\n')).catch(error => {
  const details = error instanceof AggregateError ? error.errors.map(item => item?.stack ?? item?.message ?? String(item)).join('\n') : error?.stack ?? error?.message ?? String(error);
  process.stderr.write(`${details}\n`);
  process.exitCode = 1;
});
