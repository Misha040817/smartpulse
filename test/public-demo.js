import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'smartpulse-public-demo-'));
const DATA_DIR = path.join(TMP, 'data');
const EXPORT_DIR = path.join(TMP, 'exports');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(EXPORT_DIR, { recursive: true });

const availablePort = async () => {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close((err) => err ? reject(err) : resolve()));
  return port;
};

const run = (command, args, env) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (data) => { output += data.toString(); });
  child.stderr.on('data', (data) => { output += data.toString(); });
  child.once('error', reject);
  child.once('exit', (code) => {
    if (code === 0) resolve(output);
    else reject(new Error(`${args.join(' ')} exited with ${code}\n${output}`));
  });
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let server;
let serverOutput = '';
let passed = 0;
const check = (name, condition) => {
  assert.ok(condition, name);
  passed++;
  console.log(`  ✓ ${name}`);
};

try {
  const env = {
    ...process.env,
    SMARTPULSE_DATA_DIR: DATA_DIR,
    SMARTPULSE_EXPORT_DIR: EXPORT_DIR,
    SMARTPULSE_LLM_API_KEY: '',
    SMARTPULSE_API_KEY: '',
  };
  await run(process.execPath, ['src/seed.js'], env);

  const port = await availablePort();
  const base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], {
    env: { ...env, PORT: String(port), HOST: '127.0.0.1', SMARTPULSE_PUBLIC_DEMO: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (data) => { serverOutput += data.toString(); });
  server.stderr.on('data', (data) => { serverOutput += data.toString(); });

  let health;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      health = await fetch(`${base}/api/health`);
      if (health.ok) break;
    } catch { /* Retry until the test server is ready. */ }
    await sleep(250);
  }
  assert.ok(health?.ok, `Public demo server did not start.\n${serverOutput}`);

  const dashboard = await fetch(base);
  const html = await dashboard.text();
  check('root serves the read-only dashboard snapshot', dashboard.status === 200 && html.includes('Snapshot dijana') && html.includes('baca sahaja'));
  check('dashboard does not load the interactive app', !html.includes('/js/app.js') && !html.includes('#/generate'));
  check('empty audit chart reports zero rather than one', /<text x="92" y="102"[^>]*>0<\/text>\s*<text x="92" y="120"[^>]*>audit<\/text>/.test(html));

  const status = await health.json();
  check('health check reports seeded synthetic programme data', status.ok === true && status.records >= 5);

  for (const route of ['/api/dashboard', '/api/meta', '/api/documents', '/api/programmes', '/js/app.js', '/api/export/dashboard.html']) {
    const response = await fetch(`${base}${route}`);
    check(`${route} is not exposed in public demo mode`, response.status === 404);
  }

  const write = await fetch(`${base}/api/programmes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Unexpected write', category: 'Test' }),
  });
  check('write API is blocked', write.status === 404);
  console.log(`\n${passed} checks passed, 0 failed`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (server && server.exitCode === null) {
    server.kill();
    await sleep(300);
  }
  fs.rmSync(TMP, { recursive: true, force: true });
}
