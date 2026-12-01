# Reka Bentuk Workflow n8n untuk SmartPulse

Dokumen ini menerangkan empat aliran n8n untuk memanggil API SmartPulse.

> **Status pelaksanaan (1 Dis 2026):** tiga workflow telah **dicipta dan diaktifkan** pada instance `https://n8n.demoappchat.com` melalui Public API (`X-N8N-API-KEY`). Ketiga-tiganya diuji hujung-ke-hujung.
>
> | Workflow | ID | Webhook production | Ujian |
> | --- | --- | --- | --- |
> | SmartPulse 01 - Generate Paperwork | `Dw9Czh7EMDPbZXWk` | `POST /webhook/smartpulse-generate` | 200, 1.0 s |
> | SmartPulse 02 - Audit Document | `FUOtjBEKF0yYHIXu` | `POST /webhook/smartpulse-audit` | 200, 0.7 s (NEEDS_REVISION 85) |
> | SmartPulse 03 - Forecast Programme | `tabVPUY83rp69HWz` | `POST /webhook/smartpulse-forecast` | 200, 0.6 s (83 peserta) |
>
> Workflow 04 (Approval) kekal sebagai reka bentuk sahaja.
>
> **Asas URL SmartPulse semasa:** `https://dock-quarterly-bull-partly.trycloudflare.com`. Ia terowong Cloudflare percuma — **URL bertukar** setiap kali terowong dimulakan semula. Kemas kini medan URL dalam node HTTP Request apabila itu berlaku; untuk produksi gunakan hos kekal atau terowong bernama.
>
> **Keselamatan:** webhook aktif boleh dipanggil oleh sesiapa yang mengetahui URL dan tiada pengesahan pada webhook. Nyahaktifkan bila tidak digunakan: `POST /api/v1/workflows/{id}/deactivate`.

---

## 1. Prasyarat

| Perkara | Nilai |
| --- | --- |
| SmartPulse berjalan | `http://127.0.0.1:4173` (lalai) |
| n8n | Instance tersendiri (Docker, desktop atau npm) |
| `SMARTPULSE_BASE_URL` | URL asas yang boleh dicapai **dari hos n8n**, contoh `http://127.0.0.1:4173` atau `http://host.docker.internal:4173` |
| `SMARTPULSE_API_KEY` | Nilai placeholder; dihantar sebagai `X-API-Key` |

Tetapkan pemboleh ubah dalam n8n (Settings → Variables, atau `N8N_...`/env Docker):

```dotenv
SMARTPULSE_BASE_URL=http://127.0.0.1:4173
SMARTPULSE_API_KEY=letak-nilai-rahasia-di-sini
```

**Penting mengenai `X-API-Key`:** `server.js` menyemak kunci ini **jika** `SMARTPULSE_API_KEY` ditetapkan pada pelayan. Panggilan bukan-loopback tanpa kunci yang sah menerima `401`. Permintaan dari `127.0.0.1`/`::1` (UI terbina) dikecualikan supaya demo tempatan kekal berfungsi. Jika `SMARTPULSE_API_KEY` tidak ditetapkan, tiada pengesahan API dan port tidak sepatutnya didedahkan ke rangkaian.

Jika n8n berjalan dalam Docker dan SmartPulse pada hos Windows, gunakan `http://host.docker.internal:4173` dan mulakan SmartPulse dengan `HOST=0.0.0.0` (hanya dalam rangkaian tempatan yang dipercayai), atau gunakan terowong/proksi.

---

## 2. Ringkasan aliran

| Workflow | Fail | Pencetus | Endpoint SmartPulse | Hasil |
| --- | --- | --- | --- | --- |
| 1 — Jana | `workflow-1-generate.json` | Manual | `GET /api/health`, `POST /api/generate`, `POST /api/documents/:id/export` | Dokumen baharu + DOCX |
| 2 — Ramal | `workflow-2-forecast.json` | Jadual mingguan | `GET /api/forecast/overview`, `POST /api/forecast` | Unjuran + peringatan risiko |
| 3 — Audit | `workflow-3-audit.json` | Webhook | `POST /api/audit` | Laporan audit + cabang kelulusan |
| 4 — Kelulusan | `workflow-4-approval.json` | Webhook | `GET /api/documents/:id`, `PATCH /api/documents/:id` | Status dokumen `final` (rekod kelulusan Manual) |

Semua workflow mempunyai `"active": false` dan **tidak** diaktifkan secara automatik semasa import.

---

## 3. Workflow 1 — Jana kertas kerja

**Fail:** [`n8n/workflow-1-generate.json`](n8n/workflow-1-generate.json)

```text
Mula Manual → Sediakan Input → Semak Sistem → Jana Kertas Kerja → Ada Fallback?
                                                                    ├── ya  → Peringatan Mod Templat
                                                                    └── tidak → Eksport DOCX
```

| Nod | Jenis | Tetapan utama |
| --- | --- | --- |
| Mula Manual | Manual Trigger | — |
| Sediakan Input | Set | Medan `name`, `category`, `organiser`, `date`, `venue`, `venueCapacity`, `expectedParticipants`, `budget`, … |
| Semak Sistem | HTTP Request | `GET {{$env.SMARTPULSE_BASE_URL}}/api/health` |
| Jana Kertas Kerja | HTTP Request | `POST /api/generate`, badan: `{language, templateId, useLLM, inputs}` daripada nod Set |
| Ada Fallback? | IF | `{{$json.generation.fallback}}` = true |
| Peringatan Mod Templat | No Op | Peringatan bahawa dokumen dijana tanpa LLM |
| Eksport DOCX | HTTP Request | `POST /api/documents/{{id}}/export`, `{format:"docx"}` |

Contoh badan yang dihantar oleh nod **Jana Kertas Kerja**:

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
    "venue": "Dewan Kuliah Utama",
    "venueCapacity": 300,
    "expectedParticipants": 250,
    "budget": 15000
  }
}
```

Nota: `inputs.name` wajib. Jika LLM tiada, respons tetap 200 tetapi `generation.fallback` = true.

---

## 4. Workflow 2 — Ramalan mingguan

**Fail:** [`n8n/workflow-2-forecast.json`](n8n/workflow-2-forecast.json)

```text
Jadual Mingguan → Ringkasan Sejarah → Sediakan Parameter → Jalankan Ramalan → Risiko Tinggi?
                                                                              ├── ya  → Peringatan Risiko
                                                                              └── tidak → Simpan Ringkasan
```

- `GET /api/forecast/overview` memastikan data sejarah mencukupi (minimum 5 rekod) dan memulangkan backtest.
- `Sediakan Parameter` menetapkan `category`, `date` (`{{$now.plus(30,'days').toFormat('yyyy-MM-dd')}}`), `venueCapacity`, `expectedParticipants`, `budget`.
- `POST /api/forecast` menyimpan hasil dalam `forecasting_results` dan memulangkan `forecastId`.
- Cabang risiko tinggi boleh diganti dengan nod Slack, Email atau WhatsApp; hantar `prediction.attendance`, `prediction.riskScore` dan `risks[].text`.

Jika kategori yang dipilih mempunyai kurang 3 rekod, model menggunakan kadar global dan menaikkan risiko — ini dijangka, bukan ralat.

---

## 5. Workflow 3 — Audit melalui webhook

**Fail:** [`n8n/workflow-3-audit.json`](n8n/workflow-3-audit.json)

```text
Webhook Audit → Audit Dokumen → Lulus?
                                 ├── ya  → Teruskan ke Kelulusan (workflow 4)
                                 └── tidak → Hantar Untuk Semakan
```

Webhook: `POST /webhook/smartpulse/audit`

Badan untuk dokumen tersimpan:

```json
{ "documentId": "doc_…", "useLLM": true }
```

Badan untuk fail yang dimuat naik:

```json
{ "filename": "kertas-kerja.pdf", "contentBase64": "<base64>", "language": "ms", "useLLM": true }
```

Had: fail ≤ 8 MB selepas dinyahkod, dan badan permintaan ≤ 24 MB (base64 menambah ~33%). Untuk fail besar, auditkan dokumen yang sudah disimpan dalam SmartPulse dan hantar `documentId` sahaja.

Respons yang digunakan oleh nod IF: `{{$json.report.status}}` (`PASS` / `NEEDS_REVISION` / `HIGH_RISK`).

---

## 6. Workflow 4 — Kelulusan manusia (reka bentuk, terhad)

**Fail:** [`n8n/workflow-4-approval.json`](n8n/workflow-4-approval.json)

```text
Webhook Kelulusan → Semak Dokumen → Diluluskan?
                                     ├── ya  → Tandakan Final → Rekod Kelulusan Manual
                                     └── tidak → Kembalikan Untuk Semakan
```

Webhook: `POST /webhook/smartpulse/approval`

```json
{ "documentId": "doc_…", "action": "approve", "actor": "Pn. Siti", "comment": "Bajet diluluskan" }
```

**Batasan penting:** SmartPulse belum mempunyai endpoint kelulusan.

- `PATCH /api/documents/:id` hanya menerima `status: "draft"` atau `"final"`. Nilai `submitted`, `approved` dan `needs_revision` ditulis oleh aliran audit atau migrasi, bukan oleh API.
- Jadual `approval_records` wujud tetapi tiada kod menulis atau membacanya.
- Oleh itu workflow ini hanya menetapkan `final` (yang ditukar kepada `approved` oleh migrasi pada permulaan pelayan seterusnya) dan **jejak kelulusan mesti disimpan di luar SmartPulse** (Google Sheets, pangkalan data n8n, atau sistem e-approval).

Untuk melengkapkan aliran ini, endpoint yang dicadangkan (belum wujud):

```text
POST /api/approvals  { documentId, action, actorId, comment }
GET  /api/documents/:id/approvals
```

Jangan bina workflow yang bergantung pada endpoint tersebut sehingga ia dilaksanakan.

---

## 7. Cara mengimport dan menguji

1. Dalam n8n: **Workflows → Import from File** → pilih fail JSON.
2. Tetapkan `SMARTPULSE_BASE_URL` dan `SMARTPULSE_API_KEY` dalam persekitaran n8n.
3. Buka workflow dan semak setiap nod HTTP Request: URL, header dan badan.
4. Jalankan workflow 1 secara manual dahulu; sahkan `document.id` diterima dan DOCX dimuat turun.
5. Uji workflow 2 dengan **Execute Node** pada `Ringkasan Sejarah` untuk memastikan sambungan berfungsi.
6. Untuk workflow 3/4, gunakan **Test URL** webhook n8n dengan `curl`:

```bash
curl -s -X POST "http://localhost:5678/webhook-test/smartpulse/audit" \
  -H 'Content-Type: application/json' \
  -d '{"documentId":"doc_…","useLLM":false}'
```

7. Selepas ujian, jangan aktifkan workflow dalam pengeluaran sehingga pengesahan dan HTTPS ditambah.

---

## 8. Pengendalian ralat dan operasi

| Isu | Cadangan |
| --- | --- |
| SmartPulse tidak dapat dicapai | Semak `SMARTPULSE_BASE_URL`, `HOST`/`PORT`, firewall Windows dan sama ada n8n dalam Docker |
| 400 kerana input | Nod IF sebelum HTTP atau `Continue On Fail` + Notifikasi |
| Audit lambat | Had masa 120–180 saat; LLM boleh mengambil 30–60 saat untuk dokumen panjang |
| 500 semasa eksport PDF | Chrome/Edge tiada pada hos SmartPulse — lihat [installation.md](installation.md) |
| Kebocoran kunci | Jangan letak kunci dalam JSON workflow atau nota; gunakan env/variable n8n |
| Retry | Tetapkan `Retry On Fail` 2 kali dengan selang 5 saat untuk ralat rangkaian, bukan untuk 400 |

---

## 9. Apa yang **tidak** dilakukan oleh reka bentuk ini

- Tiga workflow (01–03) dicipta dan diaktifkan pada instance sebenar; workflow 04 kekal reka bentuk.
- Tiada kunci API, token atau URL pengeluaran dimasukkan ke dalam fail JSON.
- Workflow 4 menggunakan `POST /api/documents/:id/approval` (`submit`/`approve`/`reject`/`revise`), yang kini menulis ke `approval_records`.
- Tiada pengesahan dua hala; `X-API-Key` dikuatkuasakan hanya jika `SMARTPULSE_API_KEY` ditetapkan pada pelayan (loopback dikecualikan).
