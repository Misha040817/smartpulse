// SmartPulse - end-to-end smoke test. Starts its own server instance on a test port.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
// Isolated data + export dirs so the smoke test never touches demo data.
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'smartpulse-smoke-'));
const ENV = {
  ...process.env,
  SMARTPULSE_DATA_DIR: path.join(TMP, 'data'),
  SMARTPULSE_EXPORT_DIR: path.join(TMP, 'exports'),
};
fs.mkdirSync(ENV.SMARTPULSE_DATA_DIR, { recursive: true });
fs.mkdirSync(ENV.SMARTPULSE_EXPORT_DIR, { recursive: true });
let passed = 0;
let failed = 0;
const results = [];

const check = (name, fn) => {
  try {
    fn();
    passed++;
    results.push(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    results.push(`  ✗ ${name}\n      ${err.message}`);
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}

const FULL_INPUTS = {
  name: 'Program Ujian Smoketest 2027',
  category: 'Bengkel / Seminar',
  organiser: 'Unit Ujian',
  date: '2027-05-15',
  startTime: '09:00',
  endTime: '16:00',
  venue: 'Dewan Ujian',
  venueCapacity: 100,
  targetGroup: 'Pelajar semester 1',
  expectedParticipants: 80,
  background: 'Ujian automatik.',
  objectives: '1. Ujian satu\n2. Ujian dua',
  budget: 5000,
  budgetRows: [{ item: 'Makanan', qty: 80, unitCost: 15 }],
  committeeRows: [{ name: 'Ali', role: 'Pengerusi' }],
  activityRows: [{ time: '9.00 pagi', activity: 'Pendaftaran' }],
};

const seed = spawn(process.execPath, ['src/seed.js'], { env: ENV, stdio: 'pipe' });
await new Promise((resolve, reject) => {
  seed.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('seed gagal'))));
  seed.on('error', reject);
});

const server = spawn(process.execPath, ['server.js'], {
  env: { ...ENV, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d.toString(); });
server.stderr.on('data', (d) => { serverLog += d.toString(); });

const cleanup = () => {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* ignore */ }
};

const done = async (code) => {
  server.kill();
  await sleep(300);
  cleanup();
  console.log('\n' + results.join('\n'));
  console.log(`\n${passed} lulus, ${failed} gagal`);
  if (code || failed) {
    if (failed) console.log('\n--- log pelayan (hujung) ---\n' + serverLog.split('\n').slice(-25).join('\n'));
    process.exit(1);
  }
  process.exit(0);
};

try {
  // wait for readiness
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { await api('GET', '/api/health'); ready = true; break; } catch { await sleep(250); }
  }
  assert.ok(ready, 'Pelayan tidak mula dalam 10 saat');

  const health = await api('GET', '/api/health');
  check('kesihatan API', () => assert.equal(health.ok, true));
  check('sekurang-kurangnya 5 rekod sejarah', () => assert.ok(health.records >= 5, `rekod=${health.records}`));

  const meta = await api('GET', '/api/meta');
  check('meta mengandungi 11 seksyen', () => assert.equal(meta.sections.length, 11));

  const minimal = await api('POST', '/api/generate', {
    language: 'ms', templateId: 'ringkas', useLLM: false,
    inputs: { name: 'Program Minimum Ujian', category: 'Ceramah / Forum' },
  });
  check('jana dokumen minimum: 11 seksyen', () => assert.equal(minimal.document.sections.length, 11));
  check('medan tiada dikesan', () => assert.ok(minimal.document.missing.length > 0));
  check('placeholder tidak direka', () =>
    assert.ok(minimal.document.sections.some((s) => s.body.includes('MAKLUMAT BELUM LENGKAP'))));

  const full = await api('POST', '/api/generate', {
    language: 'en', templateId: 'umk-rasmi', useLLM: false, inputs: FULL_INPUTS,
  });
  check('jana dokumen lengkap: tiada medan tiada', () => assert.equal(full.document.missing.length, 0));
  check('jana dokumen: tajuk bahasa Inggeris', () => assert.match(full.document.sections[0].title, /Programme Title/));

  const docId = full.document.id;
  const patched = await api('PATCH', `/api/documents/${docId}`, {
    sections: full.document.sections.map((s) => (s.id === 'penutup' ? { ...s, body: 'Penutup yang disunting.' } : s)),
    createVersion: true, versionNote: 'ujian',
  });
  check('suntingan disimpan', () => assert.equal(patched.document.sections[10].body, 'Penutup yang disunting.'));
  const versions = await api('GET', `/api/documents/${docId}/versions`);
  check('versi bertambah', () => assert.ok(versions.versions.length >= 2));
  const restored = await api('POST', `/api/documents/${docId}/restore/${versions.versions[versions.versions.length - 1].version}`);
  check('pemulihan versi', () => assert.ok(restored.document.sections[10].body.length > 0));

  const docx = await api('POST', `/api/documents/${docId}/export`, { format: 'docx' });
  check('eksport DOCX', () => assert.ok(docx.bytes > 2000, `bytes=${docx.bytes}`));

  if (health.pdf.available) {
    const pdf = await api('POST', `/api/documents/${docId}/export`, { format: 'pdf' });
    check('eksport PDF', () => assert.ok(pdf.bytes > 5000, `bytes=${pdf.bytes}`));
  } else {
    results.push('  ! eksport PDF dilangkau (tiada Chrome/Edge)');
  }

  const forecast = await api('POST', '/api/forecast', {
    category: 'Bengkel / Seminar', date: '2027-06-10', venueCapacity: 150,
    expectedParticipants: 100, budget: 8000,
  });
  check('ramalan: kehadiran > 0', () => assert.ok(forecast.prediction.attendance > 0));
  check('ramalan: selang keyakinan', () => assert.ok(forecast.prediction.interval.low <= forecast.prediction.attendance));
  check('ramalan: backtest MAPE', () => assert.ok(forecast.validation.mape >= 0));
  check('ramalan: cadangan sumber', () => assert.ok(forecast.resources.length >= 5));

  const before = (await api('GET', '/api/programmes')).total;
  await api('POST', '/api/programmes', {
    name: 'Rekod Ujian', category: 'Pertandingan', date: '2027-01-20',
    registered: 50, attended: 40, expenditure: 1500, budget: 1600,
  });
  const after = (await api('GET', '/api/programmes')).total;
  check('tambah rekod sejarah', () => assert.equal(after, before + 1));

  const audit = await api('GET', '/api/audit/status');
  check('status modul audit', () => assert.equal(audit.status, 'active'));

  const dashboard = await api('GET', '/api/dashboard');
  check('papan pemuka: KPI lengkap', () => assert.ok(dashboard.kpi && dashboard.kpi.paperwork >= 1));
  check('papan pemuka: data carta', () => assert.ok(Array.isArray(dashboard.trend) && dashboard.trend.length === 8));

  const auditRun = await api('POST', '/api/audit', { documentId: docId, useLLM: false });
  check('audit dokumen tersimpan', () =>
    assert.ok(['PASS', 'NEEDS_REVISION', 'HIGH_RISK', 'NOT_VERIFIED'].includes(auditRun.report.status)));
  check('audit: rubrik 4 kategori (30/25/25/20)', () =>
    assert.deepEqual(auditRun.report.rubric.map((r) => r.weight), [30, 25, 25, 20]));
  check('audit: tiada garis panduan → NOT VERIFIED tanpa skor akhir', () => {
    assert.equal(auditRun.report.status, 'NOT_VERIFIED');
    assert.equal(auditRun.report.score, null);
    assert.ok(auditRun.report.subtotal <= 75);
  });
  check('audit: penemuan mempunyai tindakan', () =>
    assert.ok(auditRun.report.findings.every((f) => typeof f.recommendation === 'string' && f.recommendation.length > 0)));

  const reports = await api('GET', '/api/audits');
  check('laporan audit disimpan', () => assert.ok(reports.audits.length >= 1));

  // upload validation: a tiny bogus file must be rejected with 400
  let rejected = false;
  try {
    await api('POST', '/api/audit', { filename: 'bogus.pdf', contentBase64: Buffer.from('not a pdf').toString('base64'), useLLM: false });
  } catch (err) {
    rejected = /400/.test(String(err.message));
  }
  check('muat naik palsu ditolak', () => assert.ok(rejected));

  const ds = await fetch(BASE + '/api/export/dataset.csv');
  const csv = await ds.text();
  check('eksport dataset CSV', () => assert.ok(csv.split('\n').length > 5 && csv.startsWith('programme_id')));

  await done(0);
} catch (err) {
  results.push(`  ✗ ralat kritikal: ${err.message}`);
  await done(1);
}
