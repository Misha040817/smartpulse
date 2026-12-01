# ERD SmartPulse

Gambar rajah penuh: [diagrams/erd.svg](diagrams/erd.svg)

![ERD SmartPulse](diagrams/erd.svg)

Skema ini ialah skema **sebenar** yang dicipta oleh `src/db.js` dalam `data/smartpulse.db`. Notasi:

- **PK** — kunci utama, **FK** — kunci asing yang dikuatkuasakan (`PRAGMA foreign_keys = ON`).
- **FK\*** — lajur rujukan yang wujud tetapi **tiada kekangan FOREIGN KEY** (rujukan logik sahaja).
- Semua tarikh/masa disimpan sebagai teks ISO 8601 (`created_at`, `start_at`, …).
- Lajur `*_json` menyimpan JSON sebagai `TEXT`.

---

## 1. Jadual dan lajur

### programmes
Sejarah program yang menjadi asas model ramalan.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK (`prg_…`) |
| name | TEXT | NOT NULL |
| category | TEXT | NOT NULL, ada indeks `idx_prog_cat` |
| organiser | TEXT | |
| start_at | TEXT | tarikh ISO |
| month | INTEGER | 1–12, disalin daripada `start_at` |
| dow | INTEGER | 0–6 (0 = Ahad) |
| venue | TEXT | |
| venue_capacity | INTEGER | |
| target_group | TEXT | |
| expected_participants | INTEGER | |
| registered | INTEGER | |
| attended | INTEGER | |
| budget | REAL | |
| expenditure | REAL | |
| status | TEXT | lalai `completed` |
| source | TEXT | lalai `seed`; rekod API = `manual` |
| created_at | TEXT | NOT NULL |

### documents
Kertas kerja yang dijana atau disunting. Dipadankan dengan istilah *paperwork*.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK (`doc_…`) |
| title | TEXT | NOT NULL |
| language | TEXT | NOT NULL, lalai `ms` |
| template_id | TEXT | NOT NULL, lalai `umk-rasmi` |
| status | TEXT | NOT NULL, lalai `draft`; nilai digunakan: `draft`, `submitted`, `approved`, `needs_revision`, `rejected` |
| inputs_json | TEXT | NOT NULL, lalai `{}` — semua medan borang |
| content_json | TEXT | NOT NULL, lalai `[]` — array 11 seksyen `{id, no, title, body}` |
| missing_json | TEXT | NOT NULL, lalai `[]` — medan tiada yang dikesan |
| model | TEXT | model LLM atau `template-fallback` |
| created_at | TEXT | NOT NULL |
| updated_at | TEXT | NOT NULL |
| owner_id | TEXT | **FK\*** → `users.id`, ditambah melalui migrasi, belum diisi |
| submitted_at | TEXT | migrasi, belum diisi |
| programme_id | TEXT | **FK\*** → `programmes.id`, migrasi, belum diisi |

### document_versions
Snapshot kandungan untuk pemulihan.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | INTEGER | PK AUTOINCREMENT |
| document_id | TEXT | NOT NULL, **FK** → `documents.id` ON DELETE CASCADE, indeks `idx_ver_doc` |
| version | INTEGER | NOT NULL, bermula 1 |
| content_json | TEXT | NOT NULL |
| inputs_json | TEXT | NOT NULL |
| note | TEXT | contoh: `Versi awal dijana AI`, `Simpan manual` |
| created_at | TEXT | NOT NULL |

### audit_reports
Laporan audit bagi dokumen tersimpan atau fail yang dimuat naik.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK (`aud_…`) |
| document_id | TEXT | **FK** → `documents.id` ON DELETE CASCADE, boleh NULL untuk muat naik, indeks `idx_audit_doc` |
| source_type | TEXT | NOT NULL, `smartpulse` atau `upload` |
| source_name | TEXT | tajuk dokumen atau nama fail |
| status | TEXT | NOT NULL: `PASS`, `NEEDS_REVISION`, `HIGH_RISK` |
| score | INTEGER | NOT NULL, 0–100 |
| compliance_pct | INTEGER | 0–100 |
| risk_level | TEXT | `Rendah`, `Sederhana`, `Tinggi` |
| summary | TEXT | ringkasan (LLM atau templat) |
| findings_json | TEXT | NOT NULL — salinan penemuan |
| rubric_json | TEXT | NOT NULL — array 5 kategori rubrik |
| model | TEXT | model LLM atau `rule-engine` |
| created_by | TEXT | nilai semasa `demo` |
| created_at | TEXT | NOT NULL |

### audit_findings
Satu baris bagi setiap penemuan audit (ditulis bersama `audit_reports`, belum dibaca oleh API).

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | INTEGER | PK AUTOINCREMENT |
| report_id | TEXT | NOT NULL, **FK** → `audit_reports.id` ON DELETE CASCADE |
| category | TEXT | `completeness`, `financial`, `compliance`, `content`, `risk` |
| severity | TEXT | `high`, `medium`, `low` |
| code | TEXT | contoh `C1`, `F2`, `P4`, `T3`, `R1`, `L1` |
| finding | TEXT | tajuk ringkas |
| explanation | TEXT | huraian |
| reference | TEXT | rujukan seksyen/garis panduan |
| recommendation | TEXT | cadangan tindakan |
| penalty | REAL | potongan markah |
| created_at | TEXT | NOT NULL |

### users
Disediakan untuk pengesahan log masuk; **belum digunakan** (mod demo).

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK |
| name | TEXT | NOT NULL |
| email | TEXT | NOT NULL, UNIQUE |
| password_hash | TEXT | NOT NULL |
| salt | TEXT | NOT NULL |
| role | TEXT | NOT NULL, lalai `student` |
| active | INTEGER | NOT NULL, lalai 1 |
| created_at | TEXT | NOT NULL |

### sessions
Sesi log masuk; **belum digunakan**.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK |
| user_id | TEXT | NOT NULL, **FK** → `users.id` ON DELETE CASCADE |
| expires_at | TEXT | NOT NULL |
| created_at | TEXT | NOT NULL |

### activity_logs
Jejak aktiviti; **belum ditulis** oleh laluan API semasa.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | INTEGER | PK AUTOINCREMENT |
| user_id | TEXT | **FK\*** → `users.id` |
| action | TEXT | NOT NULL |
| entity | TEXT | |
| entity_id | TEXT | |
| detail | TEXT | |
| created_at | TEXT | NOT NULL |

### approval_records
Rekod kelulusan; **belum digunakan** dan tiada endpoint.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK |
| document_id | TEXT | NOT NULL, **FK\*** → `documents.id` (tiada kekangan) |
| action | TEXT | NOT NULL |
| actor_id | TEXT | **FK\*** → `users.id` |
| comment | TEXT | |
| created_at | TEXT | NOT NULL |

### forecasting_results
Setiap permintaan ramalan disimpan untuk sejarah dan laporan.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK (`fc_…`) |
| category | TEXT | |
| programme_date | TEXT | |
| input_json | TEXT | NOT NULL |
| result_json | TEXT | NOT NULL — hasil penuh `predict()` termasuk pengesahan |
| model | TEXT | label kaedah model |
| created_by | TEXT | `demo` |
| created_at | TEXT | NOT NULL |

### institutional_guidelines
Teks garis panduan yang dimuat naik untuk semakan pematuhan.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | TEXT | PK (`gl_…`) |
| title | TEXT | NOT NULL |
| source_filename | TEXT | nama fail asal (jika dimuat naik) |
| text | TEXT | NOT NULL |
| uploaded_by | TEXT | `demo` |
| active | INTEGER | NOT NULL, lalai 1 |
| created_at | TEXT | NOT NULL |

### settings
Pasangan kunci-nilai. Helper `getSetting`/`setSetting` wujud; `GET /api/settings` memulangkan konfigurasi runtime, bukan isi jadual ini.

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| key | TEXT | PK |
| value | TEXT | |

### llm_logs
Log setiap panggilan LLM untuk penjanaan (audit tidak menulis ke sini).

| Lajur | Jenis | Kekangan |
| --- | --- | --- |
| id | INTEGER | PK AUTOINCREMENT |
| document_id | TEXT | **FK\*** → `documents.id`, semasa sentiasa NULL |
| model | TEXT | |
| ok | INTEGER | 1/0 |
| duration_ms | INTEGER | |
| prompt_tokens | INTEGER | |
| completion_tokens | INTEGER | |
| error | TEXT | |
| created_at | TEXT | NOT NULL |

---

## 2. Hubungan dan kardinaliti

| Induk | Anak | Lajur | Kardinaliti | Kuatkuasa |
| --- | --- | --- | --- | --- |
| documents | document_versions | document_id | 1 : N | FK, ON DELETE CASCADE |
| documents | audit_reports | document_id | 1 : N (boleh 0) | FK, ON DELETE CASCADE |
| audit_reports | audit_findings | report_id | 1 : N | FK, ON DELETE CASCADE |
| users | sessions | user_id | 1 : N | FK, ON DELETE CASCADE |
| users | documents | owner_id | 1 : N | logik (**tiada FK**) |
| users | activity_logs | user_id | 1 : N | logik |
| users | approval_records | actor_id | 1 : N | logik |
| programmes | documents | programme_id | 1 : N | logik (**tiada FK**) |
| documents | approval_records | document_id | 1 : N | logik (**tiada FK**, walaupun NOT NULL) |
| documents | llm_logs | document_id | 1 : N | logik, boleh NULL |
| programmes | forecasting_results | category + programme_date | 1 : N (padanan) | tiada kaitan baris |

Nota: `forecasting_results` tidak menyimpan `programme_id`; ia merekod input (kategori, tarikh) dan hasil. Perbandingan dengan sejarah dilakukan dalam kod, bukan melalui join.

---

## 3. View padanan istilah

View dicipta untuk memetakan istilah master prompt kepada jadual kerja. View ini **tidak digunakan** oleh kod aplikasi (tiada pertanyaan merujuknya), tetapi wujud dalam pangkalan data dan berguna untuk pertanyaan luaran.

| View | Definisi |
| --- | --- |
| `paperwork` | `documents(id, title, inputs_json AS programme_json, content_json, status, created_at, updated_at)` |
| `paperwork_versions` | `document_versions(id, document_id AS paperwork_id, version, content_json, created_at)` |
| `programme_attendance` | `programmes(id AS programme_id, registered, attended, start_at, created_at)` |
| `programme_budget` | `programmes(id AS programme_id, budget, expenditure)` |

---

## 4. Nota skema

1. **Takrifan `audit_reports` berganda.** `src/db.js` mengandungi dua pernyataan `CREATE TABLE IF NOT EXISTS audit_reports` — satu versi awal (ringkas) dan satu versi penuh. Kerana `IF NOT EXISTS`, versi pertama yang dicipta kekal; lajur tambahan (`source_type`, `source_name`, `compliance_pct`, `risk_level`, `summary`, `rubric_json`, `model`, `created_by`) ditambah oleh blok migrasi `ensureCol()`. ERD menunjukkan hasil akhir, bukan dua jadual.
2. **Status dokumen.** Migrasi menukar `final` lama kepada `approved`. `PATCH /api/documents/:id` hanya menerima `draft` atau `final`; `submitted`/`needs_revision` hanya ditulis oleh aliran audit, dan `approved` hanya melalui migrasi. Lihat [testing.md](testing.md) untuk kesan ujian.
3. **JSON dalam TEXT.** `inputs_json`, `content_json`, `missing_json`, `findings_json`, `rubric_json`, `input_json`, `result_json` di-parse di aplikasi. Jika perlu ditanya dengan SQL, gunakan `json_extract()` SQLite.
4. **Tiada jadual audit bagi `llm_logs` audit.** Modul audit memanggil LLM tetapi tidak merekod ke `llm_logs`; hanya penjanaan dokumen yang berbuat demikian.
5. **Jadual belum digunakan.** `users`, `sessions`, `activity_logs`, `approval_records` disediakan untuk fasa seterusnya. Tiada endpoint membaca atau menulis jadual ini.
