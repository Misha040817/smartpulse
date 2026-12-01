// SmartPulse - SQLite storage layer (node:sqlite, zero dependencies)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.SMARTPULSE_DATA_DIR
  ? path.resolve(process.env.SMARTPULSE_DATA_DIR)
  : path.join(ROOT, 'data');
export const EXPORT_DIR = process.env.SMARTPULSE_EXPORT_DIR
  ? path.resolve(process.env.SMARTPULSE_EXPORT_DIR)
  : path.join(ROOT, 'exports');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(EXPORT_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'smartpulse.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS programmes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  organiser TEXT,
  start_at TEXT,
  month INTEGER,
  dow INTEGER,
  venue TEXT,
  venue_capacity INTEGER,
  target_group TEXT,
  expected_participants INTEGER,
  registered INTEGER,
  attended INTEGER,
  budget REAL,
  expenditure REAL,
  status TEXT DEFAULT 'completed',
  source TEXT DEFAULT 'seed',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_prog_cat ON programmes(category);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'ms',
  template_id TEXT NOT NULL DEFAULT 'umk-rasmi',
  status TEXT NOT NULL DEFAULT 'draft',
  inputs_json TEXT NOT NULL DEFAULT '{}',
  content_json TEXT NOT NULL DEFAULT '[]',
  missing_json TEXT NOT NULL DEFAULT '[]',
  model TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  content_json TEXT NOT NULL,
  inputs_json TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ver_doc ON document_versions(document_id);

CREATE TABLE IF NOT EXISTS llm_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT,
  model TEXT,
  ok INTEGER,
  duration_ms INTEGER,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- ------------------------------------------------------------------ auth & RBAC
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);

-- ------------------------------------------------------------------ forecasting & audit
CREATE TABLE IF NOT EXISTS forecasting_results (
  id TEXT PRIMARY KEY,
  category TEXT,
  programme_date TEXT,
  input_json TEXT NOT NULL,
  result_json TEXT NOT NULL,
  model TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS institutional_guidelines (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source_filename TEXT,
  text TEXT NOT NULL,
  uploaded_by TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_reports (
  id TEXT PRIMARY KEY,
  document_id TEXT,
  source_type TEXT NOT NULL DEFAULT 'smartpulse',
  source_name TEXT,
  status TEXT NOT NULL,
  score INTEGER NOT NULL,
  compliance_pct INTEGER,
  risk_level TEXT,
  summary TEXT,
  findings_json TEXT NOT NULL DEFAULT '[]',
  rubric_json TEXT NOT NULL DEFAULT '{}',
  model TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_audit_doc ON audit_reports(document_id);

CREATE TABLE IF NOT EXISTS audit_findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id TEXT NOT NULL,
  category TEXT,
  severity TEXT,
  code TEXT,
  finding TEXT,
  explanation TEXT,
  reference TEXT,
  recommendation TEXT,
  penalty REAL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (report_id) REFERENCES audit_reports(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS approval_records (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_id TEXT,
  comment TEXT,
  created_at TEXT NOT NULL
);

-- Spec-aligned views: the app's working tables map 1:1 onto the master-prompt entities.
CREATE VIEW IF NOT EXISTS paperwork AS
  SELECT id, title, inputs_json AS programme_json, content_json, status, created_at, updated_at FROM documents;
CREATE VIEW IF NOT EXISTS paperwork_versions AS
  SELECT id, document_id AS paperwork_id, version, content_json, created_at FROM document_versions;
CREATE VIEW IF NOT EXISTS programme_attendance AS
  SELECT id AS programme_id, registered, attended, start_at, created_at FROM programmes;
CREATE VIEW IF NOT EXISTS programme_budget AS
  SELECT id AS programme_id, budget, expenditure FROM programmes;
`);

// ---------------------------------------------------------------- migrations
const cols = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
const ensureCol = (table, name, ddl) => {
  if (!cols(table).includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`);
};

// documents: ownership + programme linkage
ensureCol('documents', 'owner_id', 'TEXT');
ensureCol('documents', 'submitted_at', 'TEXT');
ensureCol('documents', 'programme_id', 'TEXT');

// audit_reports evolved from the early placeholder table
ensureCol('audit_reports', 'source_type', "TEXT NOT NULL DEFAULT 'smartpulse'");
ensureCol('audit_reports', 'source_name', 'TEXT');
ensureCol('audit_reports', 'compliance_pct', 'INTEGER');
ensureCol('audit_reports', 'risk_level', 'TEXT');
ensureCol('audit_reports', 'summary', 'TEXT');
ensureCol('audit_reports', 'rubric_json', "TEXT NOT NULL DEFAULT '{}'");
ensureCol('audit_reports', 'model', 'TEXT');
ensureCol('audit_reports', 'created_by', 'TEXT');

// audit reports may be issued without a final score (compliance NOT VERIFIED -> subtotal only)
const scoreCol = db.prepare('PRAGMA table_info(audit_reports)').all().find((c) => c.name === 'score');
if (scoreCol && Number(scoreCol.notnull) === 1) {
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec(`CREATE TABLE audit_reports_new (
    id TEXT PRIMARY KEY,
    document_id TEXT,
    source_type TEXT NOT NULL DEFAULT 'smartpulse',
    source_name TEXT,
    status TEXT NOT NULL,
    score INTEGER,
    compliance_pct INTEGER,
    risk_level TEXT,
    summary TEXT,
    findings_json TEXT NOT NULL DEFAULT '[]',
    rubric_json TEXT NOT NULL DEFAULT '{}',
    model TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
  )`);
  db.exec(`INSERT INTO audit_reports_new (id, document_id, source_type, source_name, status, score, compliance_pct, risk_level, summary, findings_json, rubric_json, model, created_by, created_at)
    SELECT id, document_id, source_type, source_name, status, score, compliance_pct, risk_level, summary, findings_json, rubric_json, model, created_by, created_at FROM audit_reports`);
  db.exec('DROP TABLE audit_reports;');
  db.exec('ALTER TABLE audit_reports_new RENAME TO audit_reports;');
  db.exec('CREATE INDEX IF NOT EXISTS idx_audit_doc ON audit_reports(document_id);');
  db.exec('PRAGMA foreign_keys = ON;');
}

// historical status label -> spec vocabulary
db.prepare("UPDATE documents SET status = 'approved' WHERE status = 'final'").run();

export const uid = (p = '') => p + crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}

export function listProgrammes({ category } = {}) {
  if (category) {
    return db.prepare('SELECT * FROM programmes WHERE category = ? ORDER BY start_at DESC').all(category);
  }
  return db.prepare('SELECT * FROM programmes ORDER BY start_at DESC').all();
}

export function allProgrammes() {
  return db.prepare('SELECT * FROM programmes ORDER BY start_at').all();
}
