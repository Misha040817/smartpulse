// SmartPulse - HTTP server (zero npm dependencies)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, uid, nowIso, ROOT, EXPORT_DIR, allProgrammes } from './src/db.js';
import { TEMPLATES, CATEGORIES, SECTIONS, generateDocument, computeMissing } from './src/generator.js';
import { predict, backtest, categorySummary } from './src/forecast.js';
import { renderDocumentHtml } from './src/exports/render.js';
import { writeDocx } from './src/exports/docx.js';
import { renderPdf, findBrowser } from './src/exports/pdf.js';
import { llmAvailable, llmConfig } from './src/llm.js';
import { runAudit } from './src/audit.js';
import { validateUpload, extractText } from './src/extract.js';
import { renderDashboardHtml } from './src/exports/dashboardHtml.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 4173);
const ARGS = process.argv.slice(2);
// `node server.js --lan` binds to all interfaces so other devices on the same network can open it.
const HOST = process.env.HOST || (ARGS.includes('--lan') ? '0.0.0.0' : '127.0.0.1');
const API_KEY = process.env.SMARTPULSE_API_KEY || '';
const PUBLIC_DEMO = process.env.SMARTPULSE_PUBLIC_DEMO === 'true';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const json = (res, code, body) => {
  const data = JSON.stringify(body);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    'Cache-Control': 'no-store',
  });
  res.end(data);
};

async function readBody(req, limit = 8 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Permintaan terlalu besar.');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  try { return JSON.parse(text); } catch { throw new Error('Badan permintaan bukan JSON yang sah.'); }
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const safe = path.normalize(rel).replace(/^([.][.][/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safe);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('403'); return true; }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }
  return false;
}

const docRow = (id) => db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
const parse = (s, fb) => { try { return JSON.parse(s); } catch { return fb; } };

function hydrateDocument(row) {
  if (!row) return null;
  const versions = db.prepare('SELECT COUNT(*) AS n FROM document_versions WHERE document_id = ?').get(row.id).n;
  return {
    id: row.id,
    title: row.title,
    language: row.language,
    templateId: row.template_id,
    status: row.status,
    inputs: parse(row.inputs_json, {}),
    sections: parse(row.content_json, []),
    missing: parse(row.missing_json, []),
    model: row.model,
    versions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function snapshot(documentId, note) {
  const row = docRow(documentId);
  if (!row) return null;
  const next = db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM document_versions WHERE document_id = ?').get(documentId).v + 1;
  db.prepare('INSERT INTO document_versions (document_id, version, content_json, inputs_json, note, created_at) VALUES (?,?,?,?,?,?)')
    .run(documentId, next, row.content_json, row.inputs_json, note || null, nowIso());
  return next;
}

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

route('GET', /^\/api\/health$/, async (req, res) => {
  json(res, 200, {
    ok: true,
    service: 'SmartPulse',
    version: '1.0.0',
    time: nowIso(),
    llm: { available: llmAvailable(), model: llmConfig.model, baseUrl: llmConfig.baseUrl },
    pdf: { available: Boolean(findBrowser()) },
    records: db.prepare('SELECT COUNT(*) AS n FROM programmes').get().n,
    documents: db.prepare('SELECT COUNT(*) AS n FROM documents').get().n,
  });
});

route('GET', /^\/api\/meta$/, async (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS n FROM programmes').get().n;
  json(res, 200, {
    categories: CATEGORIES,
    templates: TEMPLATES,
    sections: SECTIONS,
    historyCount: count,
    llmAvailable: llmAvailable(),
    pdfAvailable: Boolean(findBrowser()),
  });
});

// ---------------------------------------------------------------- dashboard
function buildDashboard() {
  const programmes = allProgrammes();
  const docs = db.prepare('SELECT id, title, status, language, template_id, model, inputs_json, content_json, missing_json, created_at, updated_at FROM documents ORDER BY updated_at DESC').all();
  const audits = db.prepare('SELECT id, document_id, source_type, source_name, status, score, risk_level, created_at FROM audit_reports ORDER BY created_at DESC').all();
  const forecasts = db.prepare('SELECT id, category, programme_date, input_json, result_json, created_at FROM forecasting_results ORDER BY created_at DESC LIMIT 20').all();
  const guidelines = db.prepare('SELECT COUNT(*) AS n FROM institutional_guidelines WHERE active = 1').get().n;

  const parseDoc = (d) => ({ ...d, inputs: parse(d.inputs_json, {}), missing: parse(d.missing_json, []) });
  const docsP = docs.map(parseDoc);

  const approved = docs.filter((d) => d.status === 'approved').length;
  const needsRevision = docs.filter((d) => ['needs_revision', 'rejected'].includes(d.status)).length;
  const submitted = docs.filter((d) => d.status === 'submitted').length;
  const scoredAudits = audits.filter((a) => a.score !== null && a.score !== undefined);
  const avgAudit = scoredAudits.length ? Math.round(scoredAudits.reduce((s, a) => s + a.score, 0) / scoredAudits.length) : null;

  // recent 8 months of attendance, anchored to the most recent programme (data may end earlier than today)
  const months = [];
  const latest = programmes.length ? new Date(programmes[programmes.length - 1].start_at) : new Date();
  const anchor = latest > new Date() ? new Date() : latest;
  for (let i = 7; i >= 0; i--) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('ms-MY', { month: 'short' }), reg: 0, att: 0, n: 0 });
  }
  for (const p of programmes) {
    const key = String(p.start_at).slice(0, 7);
    const m = months.find((x) => x.key === key);
    if (m) { m.reg += Number(p.registered || 0); m.att += Number(p.attended || 0); m.n++; }
  }

  const catCounts = {};
  for (const p of programmes) catCounts[p.category] = (catCounts[p.category] || 0) + 1;
  const categoryMix = Object.entries(catCounts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value }));

  const auditMix = [
    { label: 'Lulus', value: audits.filter((a) => a.status === 'PASS').length, color: '#15803d' },
    { label: 'Perlu semakan', value: audits.filter((a) => a.status === 'NEEDS_REVISION').length, color: '#b45309' },
    { label: 'Risiko tinggi', value: audits.filter((a) => a.status === 'HIGH_RISK').length, color: '#b42318' },
    { label: 'Tidak disahkan', value: audits.filter((a) => a.status === 'NOT_VERIFIED').length, color: '#475569' },
  ];

  // next programme forecast (from stored results, else engine preview)
  const upcoming = programmes
    .filter((p) => new Date(p.start_at) > new Date())
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at))[0];
  let predictedAttendance = null;
  if (forecasts.length) {
    const r = parse(forecasts[0].result_json, null);
    predictedAttendance = r?.prediction?.attendance ?? null;
  }
  if (predictedAttendance === null && programmes.length >= 5) {
    // indicative model estimate so the KPI is never empty on a fresh install
    const catCounts0 = programmes.reduce((acc, p) => { acc[p.category] = (acc[p.category] || 0) + 1; return acc; }, {});
    const topCat = Object.entries(catCounts0).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (topCat) {
      try {
        const est = predict({ category: topCat, date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) }, programmes);
        predictedAttendance = est.prediction.attendance;
      } catch { /* ignore */ }
    }
  }

  const activity = [
    ...docs.slice(0, 6).map((d) => ({ kind: 'document', icon: '▤', title: d.title, detail: `Kertas kerja ${docStatusLabel(d.status)}`, at: d.updated_at })),
    ...audits.slice(0, 4).map((a) => ({ kind: 'audit', icon: '✓', title: a.source_name || 'Audit dokumen', detail: `Audit ${a.status} · skor ${a.score}`, at: a.created_at })),
    ...programmes.slice(-4).reverse().map((p) => ({ kind: 'programme', icon: '▦', title: p.name, detail: `${p.category} · ${p.attended}/${p.registered} hadir`, at: p.created_at })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 8);

  const validation = programmes.length >= 5 ? backtest(programmes) : null;

  const payload = {
    kpi: {
      programmes: programmes.length,
      paperwork: docs.length,
      audited: audits.length,
      predictedAttendance,
      avgAuditScore: avgAudit,
      needsRevision,
      approved,
      submitted,
      drafts: docs.filter((d) => d.status === 'draft').length,
      guidelines,
      upcoming: upcoming ? { name: upcoming.name, date: upcoming.start_at, category: upcoming.category } : null,
    },
    trend: months.map((m) => ({ label: m.label, registered: m.reg, attended: m.att, programmes: m.n })),
    categoryMix,
    auditMix,
    validation,
    recentDocuments: docsP.slice(0, 5).map((d) => ({
      id: d.id, title: d.title, status: d.status, category: d.inputs?.category || null,
      missingCount: d.missing.length, updatedAt: d.updated_at, model: d.model,
    })),
    recentAudits: audits.slice(0, 5),
    activity,
  };
  return payload;
}

route('GET', /^\/api\/dashboard$/, (req, res) => json(res, 200, buildDashboard()));

route('GET', /^\/api\/export\/dashboard\.html$/, async (req, res) => {
  const payload = buildDashboard();
  const html = renderDashboardHtml(payload);
  const name = `smartpulse-dashboard-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.html`;
  fs.writeFileSync(path.join(EXPORT_DIR, name), html, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}"`,
  });
  res.end(html);
});

function docStatusLabel(status) {
  return ({ draft: 'draf', submitted: 'dihantar', approved: 'diluluskan', needs_revision: 'perlu semakan', rejected: 'ditolak' })[status] || status;
}

// ---------------------------------------------------------------- Module 1
route('POST', /^\/api\/generate$/, async (req, res) => {
  const body = await readBody(req);
  const inputs = body.inputs || body;
  if (!inputs || !String(inputs.name || '').trim()) {
    json(res, 400, { error: 'Nama program diperlukan untuk menjana kertas kerja.' });
    return;
  }
  const language = body.language === 'en' ? 'en' : 'ms';
  const templateId = body.templateId || inputs.templateId || 'umk-rasmi';
  const useLLM = body.useLLM !== false;

  const result = await generateDocument(inputs, {
    language,
    templateId,
    useLLM,
    log: (entry) => {
      db.prepare('INSERT INTO llm_logs (document_id, model, ok, duration_ms, prompt_tokens, completion_tokens, error, created_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(null, entry.model || llmConfig.model, entry.ok ? 1 : 0, entry.durationMs || 0,
          entry.usage?.prompt_tokens ?? null, entry.usage?.completion_tokens ?? null, entry.error || null, nowIso());
    },
  });

  const id = uid('doc_');
  const now = nowIso();
  const title = String(inputs.name).trim();
  db.prepare(`INSERT INTO documents (id,title,language,template_id,status,inputs_json,content_json,missing_json,model,created_at,updated_at)
              VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, title, language, templateId, 'draft', JSON.stringify({ ...inputs, templateId }),
      JSON.stringify(result.sections), JSON.stringify(result.missing), result.model, now, now);
  snapshot(id, result.fallback ? 'Versi awal (template tanpa AI)' : 'Versi awal dijana AI');

  json(res, 200, {
    document: hydrateDocument(docRow(id)),
    generation: {
      model: result.model,
      fallback: result.fallback,
      reason: result.reason || null,
      usage: result.usage,
      durationMs: result.durationMs,
      completeness: result.completeness,
    },
  });
});

route('GET', /^\/api\/documents$/, async (req, res) => {
  const rows = db.prepare('SELECT * FROM documents ORDER BY updated_at DESC').all();
  json(res, 200, {
    documents: rows.map((r) => {
      const d = hydrateDocument(r);
      return {
        id: d.id, title: d.title, language: d.language, templateId: d.templateId, status: d.status,
        model: d.model, versions: d.versions, updatedAt: d.updatedAt, createdAt: d.createdAt,
        missingCount: d.missing.length,
        programmeDate: d.inputs?.date || null,
        category: d.inputs?.category || null,
      };
    }),
  });
});

route('GET', /^\/api\/documents\/([^/]+)$/, async (req, res, m) => {
  const doc = hydrateDocument(docRow(m[1]));
  if (!doc) return json(res, 404, { error: 'Dokumen tidak ditemui.' });
  json(res, 200, { document: doc });
});

route('PATCH', /^\/api\/documents\/([^/]+)$/, async (req, res, m) => {
  const row = docRow(m[1]);
  if (!row) return json(res, 404, { error: 'Dokumen tidak ditemui.' });
  const body = await readBody(req);
  const sections = Array.isArray(body.sections) ? body.sections : parse(row.content_json, []);
  const inputs = body.inputs ? { ...parse(row.inputs_json, {}), ...body.inputs } : parse(row.inputs_json, {});
  const status = ['draft', 'final', 'submitted', 'approved', 'rejected', 'needs_revision'].includes(body.status) ? body.status : row.status;
  const title = body.title ? String(body.title).trim() : row.title;
  const language = body.language ? body.language : row.language;
  const templateId = body.templateId ? body.templateId : row.template_id;

  const cleanSections = sections.map((s, i) => ({
    id: s.id,
    no: s.no ?? i + 1,
    title: s.title || SECTIONS[i]?.ms || `Seksyen ${i + 1}`,
    body: String(s.body ?? ''),
  }));
  const missing = computeMissing(inputs).missing;

  db.prepare('UPDATE documents SET title=?, language=?, template_id=?, status=?, inputs_json=?, content_json=?, missing_json=?, updated_at=? WHERE id=?')
    .run(title, language, templateId, status, JSON.stringify(inputs), JSON.stringify(cleanSections), JSON.stringify(missing), nowIso(), m[1]);
  if (status !== row.status) {
    db.prepare('INSERT INTO approval_records (id, document_id, action, actor_id, comment, created_at) VALUES (?,?,?,?,?,?)')
      .run(uid('apr_'), m[1], `status:${status}`, body.actor || 'demo', body.versionNote || null, nowIso());
  }
  if (body.createVersion) snapshot(m[1], body.versionNote || 'Simpan manual');
  json(res, 200, { document: hydrateDocument(docRow(m[1])) });
});

route('DELETE', /^\/api\/documents\/([^/]+)$/, async (req, res, m) => {
  db.prepare('DELETE FROM documents WHERE id = ?').run(m[1]);
  json(res, 200, { ok: true });
});

route('GET', /^\/api\/documents\/([^/]+)\/versions$/, async (req, res, m) => {
  const rows = db.prepare('SELECT id, version, note, created_at FROM document_versions WHERE document_id = ? ORDER BY version DESC').all(m[1]);
  json(res, 200, { versions: rows.map((r) => ({ id: r.id, version: r.version, note: r.note, createdAt: r.created_at })) });
});

route('POST', /^\/api\/documents\/([^/]+)\/versions$/, async (req, res, m) => {
  const body = await readBody(req);
  if (!docRow(m[1])) return json(res, 404, { error: 'Dokumen tidak ditemui.' });
  const v = snapshot(m[1], body.note || 'Simpan manual');
  json(res, 200, { ok: true, version: v });
});

route('POST', /^\/api\/documents\/([^/]+)\/restore\/(\d+)$/, async (req, res, m) => {
  const row = docRow(m[1]);
  const ver = db.prepare('SELECT * FROM document_versions WHERE document_id = ? AND version = ?').get(m[1], Number(m[2]));
  if (!row || !ver) return json(res, 404, { error: 'Versi tidak ditemui.' });
  snapshot(m[1], `Sebelum pulih ke versi ${m[2]}`);
  db.prepare('UPDATE documents SET content_json=?, inputs_json=?, updated_at=? WHERE id=?')
    .run(ver.content_json, ver.inputs_json, nowIso(), m[1]);
  json(res, 200, { document: hydrateDocument(docRow(m[1])) });
});

route('GET', /^\/api\/documents\/([^/]+)\/approvals$/, async (req, res, m) => {
  const rows = db.prepare('SELECT * FROM approval_records WHERE document_id = ? ORDER BY created_at DESC').all(m[1]);
  json(res, 200, { approvals: rows.map((r) => ({ id: r.id, action: r.action, actor: r.actor_id, comment: r.comment, createdAt: r.created_at })) });
});

route('POST', /^\/api\/documents\/([^/]+)\/approval$/, async (req, res, m) => {
  const row = docRow(m[1]);
  if (!row) return json(res, 404, { error: 'Dokumen tidak ditemui.' });
  const body = await readBody(req);
  const action = String(body.action || '').toLowerCase();
  const map = { submit: 'submitted', approve: 'approved', reject: 'rejected', revise: 'needs_revision' };
  if (!map[action]) return json(res, 400, { error: 'Tindakan mesti salah satu: submit, approve, reject, revise.' });
  const now = nowIso();
  db.prepare('UPDATE documents SET status = ?, submitted_at = COALESCE(submitted_at, ?), updated_at = ? WHERE id = ?')
    .run(map[action], action === 'submit' ? now : row.submitted_at, now, m[1]);
  db.prepare('INSERT INTO approval_records (id, document_id, action, actor_id, comment, created_at) VALUES (?,?,?,?,?,?)')
    .run(uid('apr_'), m[1], action, body.actor || 'demo', body.comment || null, now);
  snapshot(m[1], `Kelulusan: ${action}`);
  json(res, 200, { ok: true, document: hydrateDocument(docRow(m[1])) });
});

route('GET', /^\/api\/documents\/([^/]+)\/preview$/, async (req, res, m) => {
  const row = docRow(m[1]);
  if (!row) { res.writeHead(404); res.end('Tidak ditemui'); return; }
  const html = renderDocumentHtml(row, { forPrint: false });
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
});

route('POST', /^\/api\/documents\/([^/]+)\/export$/, async (req, res, m) => {
  const row = docRow(m[1]);
  if (!row) return json(res, 404, { error: 'Dokumen tidak ditemui.' });
  const body = await readBody(req);
  const format = body.format === 'docx' ? 'docx' : 'pdf';
  const slug = String(row.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'kertas-kerja';
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const fileName = `${slug}-${stamp}.${format}`;
  const outPath = path.join(EXPORT_DIR, fileName);

  try {
    if (format === 'docx') {
      const result = writeDocx(row, outPath);
      json(res, 200, { format, file: fileName, url: `/exports/${encodeURIComponent(fileName)}`, bytes: result.bytes });
    } else {
      const html = renderDocumentHtml(row, { forPrint: true });
      const result = await renderPdf(html, outPath);
      json(res, 200, { format, file: fileName, url: `/exports/${encodeURIComponent(fileName)}`, bytes: result.bytes });
    }
  } catch (err) {
    json(res, 500, { error: `Eksport ${format.toUpperCase()} gagal: ${err.message}` });
  }
});

// ---------------------------------------------------------------- Module 2
route('POST', /^\/api\/forecast$/, async (req, res) => {
  const body = await readBody(req);
  if (!body.category) return json(res, 400, { error: 'Kategori program diperlukan.' });
  const records = allProgrammes();
  if (records.length < 5) return json(res, 400, { error: 'Data sejarah tidak mencukupi untuk unjuran (minimum 5 rekod).' });
  const result = predict(body, records);
  result.validation = backtest(records);
  result.forecastId = uid('fc_');
  db.prepare('INSERT INTO forecasting_results (id, category, programme_date, input_json, result_json, model, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(result.forecastId, body.category, body.date || null, JSON.stringify(body), JSON.stringify(result), result.modelInfo.method, 'demo', nowIso());
  json(res, 200, result);
});

route('GET', /^\/api\/forecast\/overview$/, async (req, res) => {
  const records = allProgrammes();
  json(res, 200, {
    totalRecords: records.length,
    dateRange: {
      from: records[0]?.start_at?.slice(0, 10) || null,
      to: records[records.length - 1]?.start_at?.slice(0, 10) || null,
    },
    categories: categorySummary(records),
    validation: backtest(records),
  });
});

route('GET', /^\/api\/programmes$/, async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const category = url.searchParams.get('category');
  const rows = category
    ? db.prepare('SELECT * FROM programmes WHERE category = ? ORDER BY start_at DESC').all(category)
    : db.prepare('SELECT * FROM programmes ORDER BY start_at DESC').all();
  json(res, 200, { programmes: rows, total: rows.length });
});

route('POST', /^\/api\/programmes$/, async (req, res) => {
  const body = await readBody(req);
  const required = ['name', 'category', 'registered', 'attended'];
  for (const f of required) {
    if (body[f] === undefined || body[f] === null || body[f] === '') return json(res, 400, { error: `Medan "${f}" diperlukan.` });
  }
  const d = new Date(body.start_at || body.date || nowIso().slice(0, 10));
  if (Number.isNaN(d.getTime())) return json(res, 400, { error: 'Tarikh tidak sah.' });
  if (Number(body.attended) > Number(body.registered) * 1.5) return json(res, 400, { error: 'Kehadiran tidak boleh melebihi 150% pendaftaran.' });
  const id = uid('prg_');
  db.prepare(`INSERT INTO programmes (id,name,category,organiser,start_at,month,dow,venue,venue_capacity,target_group,expected_participants,registered,attended,budget,expenditure,status,source,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, body.name, body.category, body.organiser || null, d.toISOString(),
    d.getMonth() + 1, d.getDay(), body.venue || null, body.venueCapacity || null, body.targetGroup || null,
    body.expectedParticipants || body.registered, Number(body.registered), Number(body.attended),
    body.budget != null ? Number(body.budget) : null, body.expenditure != null ? Number(body.expenditure) : null,
    body.status || 'completed', 'manual', nowIso(),
  );
  json(res, 200, { ok: true, id });
});

// ---------------------------------------------------------------- programmes management
route('DELETE', /^\/api\/programmes\/([^/]+)$/, async (req, res, m) => {
  db.prepare('DELETE FROM programmes WHERE id = ?').run(m[1]);
  json(res, 200, { ok: true });
});

route('PATCH', /^\/api\/programmes\/([^/]+)$/, async (req, res, m) => {
  const body = await readBody(req);
  const row = db.prepare('SELECT * FROM programmes WHERE id = ?').get(m[1]);
  if (!row) return json(res, 404, { error: 'Rekod tidak ditemui.' });
  const merged = {
    name: body.name ?? row.name,
    category: body.category ?? row.category,
    organiser: body.organiser ?? row.organiser,
    venue: body.venue ?? row.venue,
    venue_capacity: body.venueCapacity ?? row.venue_capacity,
    registered: body.registered ?? row.registered,
    attended: body.attended ?? row.attended,
    budget: body.budget ?? row.budget,
    expenditure: body.expenditure ?? row.expenditure,
    start_at: body.date ? new Date(body.date).toISOString() : row.start_at,
  };
  const d = new Date(merged.start_at);
  db.prepare(`UPDATE programmes SET name=?, category=?, organiser=?, venue=?, venue_capacity=?, registered=?, attended=?, budget=?, expenditure=?, start_at=?, month=?, dow=? WHERE id=?`)
    .run(merged.name, merged.category, merged.organiser, merged.venue, merged.venue_capacity, Number(merged.registered), Number(merged.attended),
      merged.budget != null ? Number(merged.budget) : null, merged.expenditure != null ? Number(merged.expenditure) : null,
      merged.start_at, d.getMonth() + 1, d.getDay(), m[1]);
  json(res, 200, { ok: true });
});

// ---------------------------------------------------------------- reports & settings
route('GET', /^\/api\/forecasts$/, async (req, res) => {
  const rows = db.prepare('SELECT id, category, programme_date, input_json, result_json, model, created_at FROM forecasting_results ORDER BY created_at DESC LIMIT 50').all();
  json(res, 200, {
    forecasts: rows.map((r) => ({
      id: r.id, category: r.category, date: r.programme_date, createdAt: r.created_at, model: r.model,
      input: parse(r.input_json, {}),
      prediction: parse(r.result_json, {})?.prediction ?? null,
    })),
  });
});

route('GET', /^\/api\/export\/dataset\.csv$/, async (req, res) => {
  const rows = allProgrammes();
  const head = ['programme_id', 'name', 'category', 'organiser', 'start_at', 'venue', 'venue_capacity', 'target_group', 'registered', 'attended', 'budget', 'expenditure'];
  const csv = [head.join(',')].concat(rows.map((r) => head.map((k) => {
    const v = k === 'programme_id' ? r.id : r[k];
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(','))).join('\n');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="smartpulse-dataset.csv"',
  });
  res.end(csv);
});

route('GET', /^\/api\/settings$/, async (req, res) => {
  const counts = {
    programmes: db.prepare('SELECT COUNT(*) AS n FROM programmes').get().n,
    documents: db.prepare('SELECT COUNT(*) AS n FROM documents').get().n,
    audits: db.prepare('SELECT COUNT(*) AS n FROM audit_reports').get().n,
    guidelines: db.prepare('SELECT COUNT(*) AS n FROM institutional_guidelines WHERE active = 1').get().n,
  };
  json(res, 200, {
    llm: { available: llmAvailable(), model: llmConfig.model, baseUrl: llmConfig.baseUrl },
    pdf: { available: Boolean(findBrowser()) },
    counts,
    templates: TEMPLATES.map((t) => ({ id: t.id, name: t.name, note: t.note })),
    categories: CATEGORIES,
  });
});

route('GET', /^\/api\/audits$/, async (req, res) => {
  const rows = db.prepare(`SELECT a.*, d.title AS document_title FROM audit_reports a
    LEFT JOIN documents d ON d.id = a.document_id ORDER BY a.created_at DESC LIMIT 100`).all();
  json(res, 200, {
    audits: rows.map((r) => ({
      id: r.id, documentId: r.document_id, documentTitle: r.document_title,
      sourceType: r.source_type, sourceName: r.source_name, status: r.status, score: r.score,
      compliance: r.compliance_pct, riskLevel: r.risk_level, summary: r.summary,
      findings: parse(r.findings_json, []), rubric: parse(r.rubric_json, {}), createdAt: r.created_at,
    })),
  });
});

// ---------------------------------------------------------------- Module 3: audit
route('POST', /^\/api\/audit$/, async (req, res) => {
  const body = await readBody(req, 24 * 1024 * 1024);
  const useLLM = body.useLLM !== false;
  const guidelines = db.prepare('SELECT id, title, text FROM institutional_guidelines WHERE active = 1').all();

  let doc;
  let meta;
  if (body.documentId) {
    const row = docRow(body.documentId);
    if (!row) return json(res, 404, { error: 'Dokumen tidak ditemui.' });
    doc = {
      sections: parse(row.content_json, []),
      inputs: parse(row.inputs_json, {}),
      language: row.language,
    };
    meta = { sourceType: 'smartpulse', sourceName: row.title, documentId: row.id };
  } else {
    if (!body.filename || !body.contentBase64) return json(res, 400, { error: 'Sediakan documentId atau fail untuk diaudit.' });
    const buffer = Buffer.from(String(body.contentBase64), 'base64');
    const check = validateUpload(buffer, body.filename);
    if (!check.ok) return json(res, 400, { error: check.reason });
    let extracted;
    try {
      extracted = await extractText(buffer, body.filename);
    } catch (err) {
      return json(res, 400, { error: `Gagal membaca fail: ${err.message}` });
    }
    if (!extracted.text || extracted.text.trim().length < 40) {
      return json(res, 400, { error: 'Teks tidak dapat diekstrak daripada fail (mungkin imej imbasan). Audit memerlukan teks yang boleh dibaca.' });
    }
    doc = { sections: null, inputs: {}, language: body.language === 'en' ? 'en' : 'ms', text: extracted.text };
    meta = { sourceType: 'upload', sourceName: body.filename, pages: extracted.pages, documentId: null };
  }

  const all = allProgrammes();
  const cat = doc.inputs?.category;
  const catRows = cat ? all.filter((p) => p.category === cat) : [];
  const withCost = catRows.filter((p) => Number(p.attended) > 0 && Number(p.expenditure) > 0);
  const historical = {
    records: all,
    costPerAttendee: withCost.length ? withCost.reduce((s, p) => s + Number(p.expenditure) / Number(p.attended), 0) / withCost.length : null,
    avgBudget: catRows.length ? catRows.reduce((s, p) => s + Number(p.budget || 0), 0) / catRows.length : null,
  };

  const report = await runAudit({ doc, guidelines, historical, useLLM, meta });
  const id = uid('aud_');
  const now = nowIso();

  db.prepare(`INSERT INTO audit_reports (id, document_id, source_type, source_name, status, score, compliance_pct, risk_level, summary, findings_json, rubric_json, model, created_by, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    id, meta.documentId, meta.sourceType, meta.sourceName, report.status, report.score, report.compliancePct,
    report.riskLevel, report.summary, JSON.stringify(report.findings), JSON.stringify(report.rubric),
    report.meta.llmModel || 'rule-engine', 'demo', now,
  );
  const insFinding = db.prepare(`INSERT INTO audit_findings (report_id, category, severity, code, finding, explanation, reference, recommendation, penalty, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  for (const f of report.findings) {
    insFinding.run(id, f.category, f.severity, f.code, f.finding, f.explanation, f.reference, f.recommendation, f.penalty ?? 0, now);
  }
  if (meta.documentId) {
    db.prepare('UPDATE documents SET status = ?, updated_at = ? WHERE id = ?').run(report.status === 'PASS' ? 'submitted' : 'needs_revision', now, meta.documentId);
    db.prepare('INSERT INTO approval_records (id, document_id, action, actor_id, comment, created_at) VALUES (?,?,?,?,?,?)')
      .run(uid('apr_'), meta.documentId, report.status === 'PASS' ? 'auto_pass' : 'auto_revision', 'system', `Audit ${report.status} (skor ${report.score ?? 'subtotal ' + report.subtotal + '/75'})`, now);
  }

  json(res, 200, { report: { id, ...report, createdAt: now } });
});

route('GET', /^\/api\/audit\/(aud_[^/]+)$/, async (req, res, m) => {
  const row = db.prepare('SELECT * FROM audit_reports WHERE id = ?').get(m[1]);
  if (!row) return json(res, 404, { error: 'Laporan audit tidak ditemui.' });
  const storedFindings = db.prepare(`SELECT category, severity, code, finding, explanation, reference, recommendation, penalty
    FROM audit_findings WHERE report_id = ? ORDER BY id`).all(m[1]);
  const rubric = parse(row.rubric_json, []);
  json(res, 200, {
    report: {
      id: row.id, documentId: row.document_id, sourceType: row.source_type, sourceName: row.source_name,
      status: row.status, score: row.score, compliancePct: row.compliance_pct, riskLevel: row.risk_level,
      summary: row.summary,
      findings: storedFindings.length ? storedFindings : parse(row.findings_json, []),
      rubric: Array.isArray(rubric) ? rubric : (rubric.rubric || []),
      meta: { llmModel: row.model, guidelineChecked: row.status !== 'NOT_VERIFIED' },
      createdAt: row.created_at,
    },
  });
});

// ---------------------------------------------------------------- guidelines
route('GET', /^\/api\/guidelines$/, async (req, res) => {
  const rows = db.prepare('SELECT id, title, source_filename, active, created_at, length(text) AS chars FROM institutional_guidelines ORDER BY created_at DESC').all();
  json(res, 200, { guidelines: rows });
});

route('POST', /^\/api\/guidelines$/, async (req, res) => {
  const body = await readBody(req, 24 * 1024 * 1024);
  if (!body.title) return json(res, 400, { error: 'Tajuk garis panduan diperlukan.' });
  let text = body.text || '';
  let filename = body.filename || null;
  if (body.contentBase64) {
    const buffer = Buffer.from(String(body.contentBase64), 'base64');
    const check = validateUpload(buffer, body.filename);
    if (!check.ok) return json(res, 400, { error: check.reason });
    try {
      const extracted = await extractText(buffer, body.filename);
      text = extracted.text;
    } catch (err) {
      return json(res, 400, { error: `Gagal membaca fail: ${err.message}` });
    }
  }
  if (!text || text.trim().length < 40) return json(res, 400, { error: 'Kandungan garis panduan terlalu ringkas.' });
  const id = uid('gl_');
  db.prepare('INSERT INTO institutional_guidelines (id, title, source_filename, text, uploaded_by, active, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id, body.title, filename, text, 'demo', 1, nowIso());
  json(res, 200, { ok: true, id, chars: text.length });
});

route('DELETE', /^\/api\/guidelines\/([^/]+)$/, async (req, res, m) => {
  db.prepare('DELETE FROM institutional_guidelines WHERE id = ?').run(m[1]);
  json(res, 200, { ok: true });
});

route('GET', /^\/api\/audit\/status$/, async (req, res) => {
  const n = db.prepare('SELECT COUNT(*) AS n FROM audit_reports').get().n;
  const g = db.prepare('SELECT COUNT(*) AS n FROM institutional_guidelines WHERE active = 1').get().n;
  json(res, 200, {
    status: 'active',
    audits: n,
    guidelines: g,
    checks: ['kelengkapan', 'kewangan', 'pematuhan', 'kandungan', 'risiko', 'penyertaan (ramalan)'],
    disclaimer: 'Audit AI adalah nasihat. Kelulusan akhir mesti dibuat oleh pentadbir manusia yang diberi kuasa.',
  });
});

// ---------------------------------------------------------------- dispatch
const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  try {
    if (PUBLIC_DEMO) {
      if (req.method === 'GET' && pathname === '/') {
        const html = renderDashboardHtml(buildDashboard());
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:;",
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        });
        res.end(html);
        return;
      }
      if (req.method !== 'GET' || pathname !== '/api/health') {
        json(res, 404, { error: 'Laluan tidak ditemui.' });
        return;
      }
    }

    // Optional API key for non-local callers (e.g. n8n): set SMARTPULSE_API_KEY to enable.
    // Loopback requests (the bundled UI) keep working without a key.
    if (API_KEY && pathname.startsWith('/api/') && pathname !== '/api/health') {
      const provided = req.headers['x-api-key'];
      const remote = req.socket.remoteAddress || '';
      const isLocal = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
      if (!isLocal && provided !== API_KEY) {
        json(res, 401, { error: 'Kunci API tidak sah. Sertakan header X-API-Key.' });
        return;
      }
    }

    if (pathname.startsWith('/exports/')) {
      const name = path.basename(pathname);
      const file = path.join(EXPORT_DIR, name);
      if (!fs.existsSync(file)) { res.writeHead(404); res.end('Fail tidak ditemui'); return; }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Content-Length': fs.statSync(file).size,
      });
      fs.createReadStream(file).pipe(res);
      return;
    }

    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.pattern.exec(pathname);
      if (!m) continue;
      await r.handler(req, res, m);
      console.log(`${req.method} ${pathname} → ${res.statusCode} (${Date.now() - started}ms)`);
      return;
    }

    if (req.method === 'GET' && serveStatic(req, res, pathname)) return;
    if (req.method === 'GET' && !pathname.startsWith('/api/')) return serveStatic(req, res, '/index.html');

    json(res, 404, { error: 'Laluan tidak ditemui.' });
  } catch (err) {
    console.error('RALAT', err);
    const message = String(err.message || err);
    const code = /JSON|terlalu besar/i.test(message) ? 400 : 500;
    if (!res.headersSent) json(res, code, { error: message });
  }
});

server.listen(PORT, HOST, () => {
  const lan = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`\n  SmartPulse · Generate. Predict. Audit.`);
  console.log(`  → http://127.0.0.1:${PORT}`);
  if (HOST === '0.0.0.0' && lan.length) {
    console.log(`  → rangkaian (kongsi pautan ini): http://${lan[0]}:${PORT}`);
  }
  console.log(`  LLM: ${llmAvailable() ? llmConfig.model + ' (' + llmConfig.baseUrl + ')' : 'TIADA KUNCI API — mod templat'}`);
  console.log(`  PDF: ${findBrowser() ? 'Chrome/Edge sedia' : 'tiada pelayar dijumpai'}`);
  console.log(`  Rekod sejarah: ${db.prepare('SELECT COUNT(*) AS n FROM programmes').get().n}\n`);
});
