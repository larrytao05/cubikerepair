import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import './support.mjs';

const modeFile = join(process.env.CUBIKE_TEST_DIR, 'mode');
const logFile = join(process.env.CUBIKE_TEST_DIR, 'requests');
writeFileSync(modeFile, 'normal');
writeFileSync(logFile, '');
const target = new URL(process.env.SUPABASE_URL);
const proxy = http.createServer((req, res) => {
  const mode = readFileSync(modeFile, 'utf8');
  appendFileSync(logFile, `${req.method} ${req.url}\n`);
  if (mode === 'fail') { res.writeHead(503); res.end('unavailable'); return; }
  const forward = () => {
    const upstream = http.request({ hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...req.headers, host: target.host } }, response => { res.writeHead(response.statusCode, response.headers); response.pipe(res); });
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(503); res.end(); });
    req.pipe(upstream);
  };
  if (mode === 'delay') setTimeout(forward, 3000); else forward();
});
proxy.listen(45421, '127.0.0.1');
const app = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', '45422'], { stdio: 'inherit', env: { ...process.env, SUPABASE_URL: 'http://127.0.0.1:45421' } });
function stop() { app.kill(); proxy.close(); rmSync(process.env.CUBIKE_TEST_DIR, { recursive: true, force: true }); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
app.on('exit', code => process.exit(code ?? 0));
