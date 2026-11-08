import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from '@playwright/test';
import './support.mjs';

test('real upload action enforces roles and framework request limits', async () => {
  const child = spawn(process.execPath, ['tests/media-action.mjs'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  const output = [];
  child.stdout.on('data', chunk => output.push(chunk));
  child.stderr.on('data', chunk => output.push(chunk));
  const result = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  assert.equal(result.code, 0, Buffer.concat(output).toString('utf8'));
});
