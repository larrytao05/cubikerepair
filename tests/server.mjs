import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import './support.mjs';

const modeFile = join(process.env.CUBIKE_TEST_DIR, 'mode');
const logFile = join(process.env.CUBIKE_TEST_DIR, 'requests');
writeFileSync(modeFile, 'normal');
writeFileSync(logFile, '');
let enableCalls = 0;
let previousMode = 'normal';
const target = new URL(process.env.SUPABASE_URL);
const appEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => ![
  'TEST_SERVICE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_DB_URL',
].includes(name)));
const proxy = http.createServer((req, res) => {
  const mode = readFileSync(modeFile, 'utf8');
  if (mode !== previousMode) { enableCalls = 0; previousMode = mode; }
  appendFileSync(logFile, `${req.method} ${req.url}\n`);
  const adminCreate = req.method === 'POST' && req.url.startsWith('/auth/v1/admin/users');
  const enableRpc = req.method === 'POST' && req.url.startsWith('/rest/v1/rpc/enable_guide_editor');
  if (mode === 'fail' || (mode === 'fail-guides' && req.url.startsWith('/rest/v1/guides?')) || (mode === 'fail-auth' && req.url.startsWith('/auth/v1/')) || (mode === 'fail-auth-admin' && adminCreate)) { res.writeHead(503); res.end('unavailable'); return; }
  if (mode === 'deny-final-enable' && enableRpc && ++enableCalls === 2) { writeFileSync(modeFile, 'normal'); res.writeHead(403, { 'content-type': 'application/json' }); res.end(JSON.stringify({ code: '42501', message: 'permission denied' })); return; }
  const dropFinalEnable = mode === 'drop-final-enable' && enableRpc && ++enableCalls === 2;
  const dropCommittedSave = mode === 'commit-drop' && req.url.startsWith('/rest/v1/rpc/save_guide');
  const forward = () => {
    const upstream = http.request({ hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...req.headers, host: target.host } }, response => {
      if (dropCommittedSave || dropFinalEnable) {
        response.resume();
        response.on('end', () => { writeFileSync(modeFile, 'normal'); res.destroy(); });
        return;
      }
      res.writeHead(response.statusCode, response.headers); response.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(503); res.end(); });
    req.pipe(upstream);
  };
  if (mode === 'delay') setTimeout(forward, 3000); else forward();
});
proxy.listen(45421, '127.0.0.1');
const app = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', '45422'], { stdio: 'inherit', env: { ...appEnv, SUPABASE_URL: 'http://127.0.0.1:45421' } });
function stop() { app.kill(); proxy.close(); rmSync(process.env.CUBIKE_TEST_DIR, { recursive: true, force: true }); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
app.on('exit', code => process.exit(code ?? 0));
