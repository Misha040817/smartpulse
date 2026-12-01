# Rujukan API SmartPulse

Semua laluan di bawah `/api` pada pelayan yang sama (`http://127.0.0.1:4173` secara lalai). Badan permintaan dan respons ialah JSON (`Content-Type: application/json`), kecuali yang dinyatakan.

- **Pengesahan:** tiada. Server tidak menyemak kunci API, sesi atau token. Jangan dedahkan port ini ke rangkaian awam tanpa proksi yang menambah pengesahan.
- **Had badan:** 8 MB (lalai); 24 MB untuk `POST /api/audit` dan `POST /api/guidelines`.
- **Format ralat:** `{ "error": "mesej dalam Bahasa Melayu" }`.
- **Kod status:** 200 berjaya, 400 input tidak sah, 404 tidak ditemui, 500 ralat pelayan (termasuk badan bukan JSON).

---

## 1. Ringkasan endpoint

| Kaedah | Laluan | Fungsi | Kod biasa |
| --- | --- | --- | --- |
| GET | `/api/health` | Status sistem, LLM, PDF, kiraan | 200 |
| GET | `/api/meta` | Kategori, template, 11 seksyen | 200 |
| GET | `/api/dashboard` | KPI, trend 8 bulan, campuran kategori, aktiviti | 200 |
| POST | `/api/generate` | Jana kertas kerja | 200, 400 |
| GET | `/api/documents` | Senarai dokumen | 200 |
| GET | `/api/documents/:id` | Dokumen penuh | 200, 404 |
| PATCH | `/api/documents/:id` | Kemas kini seksyen/inputs/status | 200, 404 |
| DELETE | `/api/documents/:id` | Padam dokumen (versi ikut CASCADE) | 200 |
| GET | `/api/documents/:id/versions` | Senarai versi | 200 |
| POST | `/api/documents/:id/versions` | Simpan snapshot | 200, 404 |
| POST | `/api/documents/:id/restore/:version` | Pulihkan versi | 200, 404 |
| GET | `/api/documents/:id/preview` | HTML dokumen | 200, 404 (HTML) |
| POST | `/api/documents/:id/export` | Eksport PDF/DOCX | 200, 404, 500 |
| POST | `/api/forecast` | Ramalan program | 200, 400 |
| GET | `/api/forecast/overview` | Ringkasan sejarah + backtest | 200 |
| GET | `/api/programmes` | Senarai program (`?category=`) | 200 |
| POST | `/api/programmes` | Tambah rekod sejarah | 200, 400 |
| PATCH | `/api/programmes/:id` | Kemas kini rekod | 200, 404 |
| DELETE | `/api/programmes/:id` | Padam rekod | 200 |
| GET | `/api/forecasts` | 50 ramalan terkini | 200 |
| POST | `/api/audit` | Audit dokumen atau fail | 200, 400, 404 |
| GET | `/api/audit/:id` | Laporan audit (`aud_…`) | 200, 404 |
| GET | `/api/audits` | 100 laporan terkini | 200 |
| GET | `/api/audit/status` | Status modul audit | 200 |
| GET | `/api/guidelines` | Senarai garis panduan | 200 |
| POST | `/api/guidelines` | Tambah garis panduan | 200, 400 |
| DELETE | `/api/guidelines/:id` | Padam garis panduan | 200 |
| GET | `/api/export/dataset.csv` | CSV semua program | 200 |
| GET | `/api/settings` | Konfigurasi runtime + kiraan | 200 |
| GET | `/exports/:fail` | Muat turun fail yang dijana | 200, 404 |

---

## 2. Contoh

### GET /api/health

```json
{
  "ok": true,
  "service": "SmartPulse",
  "version": "1.0.0",
  "time": "2026-11-30T12:00:00.000Z",
  "llm": { "available": true, "model": "deepseek-chat", "baseUrl": "https://api.deepseek.com" },
  "pdf": { "available": true },
  "records": 59,
  "documents": 3
}
```

### GET /api/meta

```json
{
  "categories": ["Bengkel / Seminar", "Kursus / Latihan", "…"],
  "templates": [{ "id": "umk-rasmi", "name": "Template Rasmi Universiti (UMK)", "note": "…" }],
  "sections": [{ "id": "tajuk", "no": 1, "ms": "Tajuk Program", "en": "Programme Title" }],
  "historyCount": 59,
  "llmAvailable": true,
  "pdfAvailable": true
}
```

### POST /api/generate

Permintaan:

```json
{
  "language": "ms",
  "templateId": "umk-rasmi",
  "useLLM": true,
  "inputs": {
    "name": "Program Motivasi Kecemerlangan Akademik 2027",
    "category": "Program Motivasi",
    "organiser": "Fakulti Keusahawanan dan Perniagaan",
    "date": "2027-03-14",
    "startTime": "08:00",
    "endTime": "17:00",
    "venue": "Dewan Kuliah Utama",
    "venueCapacity": 300,
    "targetGroup": "Pelajar semester 1",
    "expectedParticipants": 250,
    "background": "…",
    "objectives": "1. …\n2. …",
    "budget": 15000,
    "budgetRows": [{ "item": "Makanan peserta", "qty": 250, "unitCost": 20 }],
    "committeeRows": [{ "name": "Ali", "role": "Pengerusi" }],
    "activityRows": [{ "time": "8.00 pagi", "activity": "Pendaftaran" }]
  }
}
```

Respons (ringkas):

```json
{
  "document": {
    "id": "doc_…",
    "title": "Program Motivasi Kecemerlangan Akademik 2027",
    "language": "ms",
    "templateId": "umk-rasmi",
    "status": "draft",
    "inputs": { "…": "…" },
    "sections": [{ "id": "tajuk", "no": 1, "title": "Tajuk Program", "body": "…" }],
    "missing": [{ "key": "venue", "label": "Tempat program", "section": "tarikh_masa_tempat", "required": true }],
    "model": "deepseek-chat",
    "versions": 1,
    "createdAt": "2026-11-30T12:00:00.000Z",
    "updatedAt": "2026-11-30T12:00:00.000Z"
  },
  "generation": {
    "model": "deepseek-chat",
    "fallback": false,
    "reason": null,
    "usage": { "prompt_tokens": 1200, "completion_tokens": 2400 },
    "durationMs": 8200,
    "completeness": 75
  }
}
```

Nota: `inputs.name` wajib. Jika `useLLM` palsu atau tiada kunci, `generation.fallback` = `true`, `model` = `template-fallback`, dan `reason` menerangkan sebab.

### PATCH /api/documents/:id

```json
{
  "sections": [{ "id": "penutup", "no": 11, "title": "Penutup", "body": "Teks baharu." }],
  "inputs": { "venue": "Dewan Baharu" },
  "status": "draft",
  "createVersion": true,
  "versionNote": "Selepas semakan pensyarah"
}
```

Respons: `{ "document": { … } }`. `sections` menggantikan **semua** seksyen yang dihantar; untuk mengekalkan yang lain, hantar senarai penuh. `status` hanya menerima `draft` atau `final`.

### POST /api/documents/:id/export

```json
{ "format": "pdf" }
```

```json
{ "format": "pdf", "file": "program-motivasi-…-2026-11-30-12-00-00.pdf", "url": "/exports/program-motivasi-…pdf", "bytes": 84213 }
```

`format` selain `docx` dianggap `pdf`.

### POST /api/forecast

```json
{ "category": "Bengkel / Seminar", "date": "2027-06-10", "venueCapacity": 150, "expectedParticipants": 100, "budget": 8000 }
```

```json
{
  "input": { "category": "Bengkel / Seminar", "date": "2027-06-10", "venueCapacity": 150, "expectedParticipants": 100, "budget": 8000 },
  "prediction": {
    "attendance": 88,
    "attendanceRate": 0.88,
    "interval": { "low": 76, "high": 102, "confidence": "80%" },
    "expenditure": 7520,
    "expenditureBasis": "budget",
    "capacityUtilisation": 0.587,
    "riskLevel": "Rendah",
    "riskScore": 10,
    "confidence": "Tinggi"
  },
  "drivers": [{ "label": "Kadar kehadiran asas kategori (Bengkel / Seminar)", "value": 0.86, "effect": "asas" }],
  "resources": [{ "item": "AJK / urus setia", "qty": 9, "unit": "orang" }],
  "risks": [],
  "notes": [],
  "comparables": [{ "name": "…", "date": "2025-09-12", "registered": 120, "attended": 104, "rate": 0.867, "expenditure": 7200 }],
  "modelInfo": { "recordsUsed": 59, "categoryRecords": 12, "showUpRateGlobal": 0.82, "costPerAttendee": 46, "method": "Kadar kehadiran berwajaran resensi × faktor bulan × faktor hari, diselaraskan dengan kapasiti tempat", "builtAt": "…" },
  "validation": { "n": 59, "mae": 9.4, "mape": 8.1, "withinInterval": 91.1 },
  "forecastId": "fc_…"
}
```

Nilai di atas ialah **contoh bentuk**, bukan keputusan sebenar.

### GET /api/programmes?category=Bengkel%20%2F%20Seminar

```json
{ "programmes": [{ "id": "prg_…", "name": "…", "category": "Bengkel / Seminar", "start_at": "2025-09-12T00:00:00.000Z", "registered": 120, "attended": 104, "budget": 7800, "expenditure": 7200 }], "total": 12 }
```

### POST /api/programmes

```json
{ "name": "Program Ujian", "category": "Pertandingan", "start_at": "2027-01-20", "registered": 50, "attended": 40, "budget": 1600, "expenditure": 1500 }
```

Respons: `{ "ok": true, "id": "prg_…" }`.

Medan wajib: `name`, `category`, `registered`, `attended`. Tarikh dibaca daripada **`start_at`** (bukan `date`). Jika tiada, tarikh hari ini digunakan. `attended` tidak boleh melebihi 1.5 × `registered`.

### POST /api/audit

Audit dokumen tersimpan:

```json
{ "documentId": "doc_…", "useLLM": true }
```

Audit fail yang dimuat naik:

```json
{ "filename": "kertas-kerja.pdf", "contentBase64": "<base64>", "language": "ms", "useLLM": true }
```

Respons (ringkas):

```json
{
  "report": {
    "id": "aud_…",
    "documentId": "doc_…",
    "sourceType": "smartpulse",
    "sourceName": "Program Motivasi Kecemerlangan Akademik 2027",
    "status": "NEEDS_REVISION",
    "score": 72,
    "compliancePct": 75,
    "riskLevel": "Sederhana",
    "summary": "…",
    "rubric": [{ "key": "completeness", "label": "Kelengkapan", "weight": 30, "deduction": 6, "score": 24 }],
    "findings": [{
      "category": "completeness",
      "severity": "medium",
      "code": "C2",
      "finding": "Nama penganjur tidak dinyatakan",
      "explanation": "…",
      "reference": "Seksyen 3/5/6 kertas kerja",
      "recommendation": "…",
      "penalty": 2
    }],
    "meta": { "llmUsed": true, "llmModel": "deepseek-chat", "guidelineChecked": false, "words": 812, "sectionsFound": 11, "rubricVersion": "v1.0" },
    "createdAt": "2026-11-30T12:00:00.000Z"
  }
}
```

Jika `documentId` diberi, status dokumen dikemas kini: `PASS` → `submitted`, selain itu `needs_revision`.

### POST /api/guidelines

```json
{ "title": "Garis Panduan Kertas Kerja UMK", "text": "…sekurang-kurangnya 40 aksara…" }
```

atau

```json
{ "title": "Garis Panduan UMK", "filename": "garis-panduan.pdf", "contentBase64": "<base64>" }
```

Respons: `{ "ok": true, "id": "gl_…", "chars": 4321 }`.

### GET /api/audit/status

```json
{
  "status": "active",
  "audits": 8,
  "guidelines": 0,
  "checks": ["kelengkapan", "kewangan", "pematuhan", "kandungan", "risiko", "penyertaan (ramalan)"],
  "disclaimer": "Audit AI adalah nasihat. Kelulusan akhir mesti dibuat oleh pentadbir manusia yang diberi kuasa."
}
```

### GET /api/dashboard

```json
{
  "kpi": { "programmes": 59, "paperwork": 3, "audited": 8, "predictedAttendance": 88, "avgAuditScore": 74, "needsRevision": 2, "approved": 1, "submitted": 1, "drafts": 1, "guidelines": 0, "upcoming": null },
  "trend": [{ "label": "Ogo", "registered": 340, "attended": 290, "programmes": 4 }],
  "categoryMix": [{ "label": "Bengkel / Seminar", "value": 12 }],
  "auditMix": [{ "label": "Lulus", "value": 3, "color": "#15803d" }],
  "validation": { "n": 59, "mae": 9.4, "mape": 8.1, "withinInterval": 91.1 },
  "recentDocuments": [],
  "recentAudits": [],
  "activity": []
}
```

### GET /api/settings

```json
{
  "llm": { "available": true, "model": "deepseek-chat", "baseUrl": "https://api.deepseek.com" },
  "pdf": { "available": true },
  "counts": { "programmes": 59, "documents": 3, "audits": 8, "guidelines": 0 },
  "templates": [{ "id": "umk-rasmi", "name": "Template Rasmi Universiti (UMK)", "note": "…" }],
  "categories": ["…"]
}
```

### GET /api/export/dataset.csv

Memulangkan CSV (`text/csv; charset=utf-8`) dengan pengepala:

```text
programme_id,name,category,organiser,start_at,venue,venue_capacity,target_group,registered,attended,budget,expenditure
```

---

## 3. Perbezaan kecil yang perlu diketahui

| Perkara | Tingkah laku sebenar |
| --- | --- |
| `GET /api/audit/:id` | `findings` dibaca semula daripada jadual `audit_findings` (fallback kepada `findings_json`); `rubric` sentiasa array |
| `GET /api/documents` | Tidak memulangkan `owner_id`, `programme_id`, `submitted_at` |
| `PATCH /api/documents/:id` | `status` menerima `draft`, `final`, `submitted`, `approved`, `rejected`, `needs_revision`; setiap perubahan status direkod dalam `approval_records` |
| `POST /api/documents/:id/approval` | Tindakan `submit`, `approve`, `reject`, `revise`; mengemas kini status + `submitted_at` + rekod kelulusan + versi |
| `GET /api/documents/:id/approvals` | Sejarah tindakan kelulusan bagi dokumen |
| `POST /api/programmes` | Menerima `start_at` atau `date` (alias) |
| `GET /api/audits` | Memulangkan `findings` dan `rubric` penuh untuk setiap laporan (boleh besar) |
| `POST /api/audit` | Penemuan disimpan dalam `audit_findings` dan dibaca semula oleh `GET /api/audit/:id` |
| `GET /api/forecast/overview` | Mengira backtest setiap permintaan (O(n²) untuk n rekod) |
| Semua laluan | Jika `SMARTPULSE_API_KEY` ditetapkan, panggilan bukan-loopback mesti menyertakan `X-API-Key`; UI tempatan (127.0.0.1) dikecualikan |
