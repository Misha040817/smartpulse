# SmartPulse

**Generate. Predict. Audit.**

Sistem perancangan program dan audit kertas kerja untuk universiti, kolej dan persatuan pelajar di Malaysia. Aplikasi web Node.js dengan pangkalan data SQLite terbina dalam, penjanaan dokumen melalui DeepSeek API, model ramalan statistik tulisan sendiri, dan eksport PDF/DOCX.

---

## Status

| Modul | Keadaan |
| --- | --- |
| 1 — Penjana Kertas Kerja AI | Berfungsi (LLM + fallback templat) |
| 2 — Ramalan Program | Berfungsi (model statistik + backtest) |
| 3 — Audit Kertas Kerja | Berfungsi (enjin peraturan + LLM advisory) |
| Pengesahan log masuk / peranan | Belum dikuatkuasakan (jadual disediakan, mod demo) |
| Rekod kelulusan | Berfungsi (`approval_records` + `POST /api/documents/:id/approval`) |

Aplikasi ini dijalankan secara tempatan untuk satu pengguna. Lihat [Had dan nota](#had-dan-nota).

---

## Dokumentasi

| Dokumen | Kandungan |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | Seni bina, komponen, aliran data, keputusan reka bentuk |
| [docs/erd.md](docs/erd.md) | ERD semua jadual, kunci dan kardinaliti |
| [docs/api.md](docs/api.md) | Rujukan semua endpoint dengan contoh |
| [docs/testing.md](docs/testing.md) | Ujian manual, `npm run smoke`, kes negatif |
| [docs/installation.md](docs/installation.md) | Pemasangan, konfigurasi, penyelesaian masalah |
| [docs/n8n-workflows.md](docs/n8n-workflows.md) | Reka bentuk 4 workflow n8n (tidak diaktifkan) |

Gambar rajah: [seni bina](docs/diagrams/architecture.svg) · [DFD](docs/diagrams/dfd.svg) · [ERD](docs/diagrams/erd.svg)

---

## Apa yang berfungsi

### Modul 1 — Penjana Kertas Kerja AI
- Borang fakta program: nama, kategori, penganjur, tarikh/masa, tempat, latar belakang, kumpulan sasaran, peserta dijangka, objektif, bajet + butiran, jawatankuasa, tentatif.
- 11 seksyen rasmi: Tajuk, Latar Belakang, Pengenalan, Objektif, Tarikh/Masa/Tempat, Kumpulan Sasaran, Tentatif, Jawatankuasa, Anggaran Perbelanjaan, Impak, Penutup.
- Peraturan **jangan reka fakta**: medan tiada ditanda `[MAKLUMAT BELUM LENGKAP: …]`. Kod (bukan LLM) yang mengira medan tiada dan menyemak jumlah bajet vs butiran.
- Dwibahasa BM/EN, tiga template (`umk-rasmi`, `kelab-persatuan`, `ringkas`).
- Suntingan seksyen demi seksyen, versi boleh dipulihkan, pratonton HTML.
- Eksport **PDF** (Chrome/Edge headless) dan **DOCX** (penulis OOXML + ZIP sendiri).
- Mod templat tanpa LLM jika tiada kunci API atau AI dimatikan.

### Modul 2 — Ramalan Program
Input: kategori, tarikh, kapasiti tempat, peserta dijangka, bajet.
Output: unjuran kehadiran + selang 80%, kadar kehadiran, perbelanjaan dijangka, penggunaan kapasiti, tahap dan skor risiko, keyakinan, pemacu, sumber, perbandingan, maklumat model, dan pengesahan backtest.

```text
kadar asas kategori (berwajaran resensi, half-life 24 bulan)
× faktor bulan (kawalan-susut ke arah 1.0)
× faktor hari
→ dihadkan oleh kapasiti tempat
```

Model ini ditulis sendiri dalam JavaScript (tiada scikit-learn) kerana persekitaran projek tiada Python/pip. Setiap nombor boleh dijelaskan dan diuji dengan backtest leave-one-out (MAE, MAPE, % dalam selang 80%).

### Modul 3 — Audit Kertas Kerja
- Audit dokumen tersimpan atau muat naik PDF/DOCX/TXT (mammoth + pdf-parse, had 8 MB).
- Rubrik (mengikut skill `smartpulse-programme-management`): kelengkapan 30, ketepatan kewangan 25, pematuhan 25, kualiti kandungan 20. Penemuan risiko dilaporkan sebagai *override*, bukan mata markah.
- Status: skor ≥ 90 `PASS`, 70–89 `NEEDS_REVISION`, < 70 `HIGH_RISK`; penemuan kritikal (high) membatalkan PASS.
- Jika tiada garis panduan institusi dimuat naik: pematuhan ditanda **NOT VERIFIED**, hanya subtotal **/75** dilaporkan dan **tiada skor akhir atau PASS** dikeluarkan.
- Enjin peraturan menyemak struktur, fakta wajib, pemegang tempat, integriti bajet, item berganda, kos sifar, kos per peserta vs sejarah, susunan seksyen, nombor rujukan, blok tandatangan, garis panduan institusi, ayat berulang, objektif tidak boleh diukur, panjang dan bahasa.
- LLM memberi maksimum 5 penemuan advisory; teks dokumen disanitasi daripada arahan (prompt injection) sebelum dihantar.
- **Audit bersifat nasihat. Kelulusan akhir mesti dibuat oleh pentadbir manusia.**

### Sokongan
- **Dashboard**: KPI, trend 8 bulan, campuran kategori, taburan audit, aktiviti terkini.
- **Programme Management**: tambah, sunting, padam rekod sejarah; eksport CSV.
- **Document History**: senarai dokumen, versi, pemulihan.
- **Reports**: 50 ramalan terkini dan 100 audit terkini.
- **Settings**: status LLM/PDF, kiraan, template, kategori; tema terang/gelap.

---

## Keperluan

- **Node.js ≥ 22.5** (diuji v24.15.0). `node:sqlite` memerlukan flag `--experimental-sqlite` pada Node 22.5–22.12; mulai 22.13/23.4 tidak lagi.
- **Chrome atau Edge** untuk eksport PDF (ditemui automatik; boleh ditetapkan dengan `CHROME_PATH`).
- **Kunci API LLM** (pilihan). Tanpa kunci, mod templat dan audit berasaskan peraturan digunakan.

---

## Mula pantas

```bash
cd projects/smartpulse
npm ci             # install locked dependencies
npm run seed       # data sejarah demo sintetik
npm start          # http://127.0.0.1:4173
```

```bash
npm run seed:add   # isi data demo hanya jika jadual kosong
npm run smoke      # ujian hujung-ke-hujung (port 4199, data sementara)
```

Konfigurasi LLM dalam `.env` (salin daripada `.env.example`):

```dotenv
SMARTPULSE_LLM_BASE_URL=https://api.deepseek.com
SMARTPULSE_LLM_MODEL=deepseek-chat
SMARTPULSE_LLM_API_KEY=sk-...
```

Pilihan lain: `PORT`, `HOST`, `CHROME_PATH`, `SMARTPULSE_DATA_DIR`, `SMARTPULSE_EXPORT_DIR`. Jika `SMARTPULSE_LLM_API_KEY` tiada, server cuba `DEEPSEEK_API_KEY` daripada `.env` atau store kunci Hermes pada mesin ini (lihat [docs/installation.md](docs/installation.md)).

### Demo web awam

Repositori menyediakan [Render Blueprint](render.yaml) untuk demo awam percuma di rantau Singapura. Selepas menghubungkan repo ini ke Render dan mencipta Blueprint, Render membina serta menerbitkan URL `onrender.com` dan menggunakan semula commit baharu dari `main` selepas GitHub Actions lulus.

Demo awam sengaja **baca sahaja**: ia memaparkan snapshot dashboard daripada data sintetik dan menyekat API serta halaman interaktif yang lain. Ia tidak menggunakan pangkalan data tempatan atau kunci API. Pangkalan data SQLite demo dijana semula apabila perkhidmatan bermula; Render Free boleh tidur dan memadam fail setempat apabila tidur, mula semula atau deploy. Jangan gunakan demo percuma untuk data sebenar atau simpanan kekal. Aplikasi penuh kekal tersedia secara tempatan dengan `npm start`; lihat [docs/installation.md](docs/installation.md) untuk langkah deploy.

---

## Struktur projek

```text
server.js                 pelayan HTTP + routing /api (tiada Express)
src/db.js                 skema SQLite, migrasi, view
src/llm.js                klien LLM (JSON mode), pemuat .env
src/generator.js          Modul 1: fakta → prompt → 11 seksyen + fallback
src/forecast.js           Modul 2: model, unjuran, risiko, backtest
src/audit.js              Modul 3: enjin peraturan + LLM advisory + rubrik
src/extract.js            ekstraksi PDF/DOCX/TXT + sanitasi prompt
src/seed.js               data demo deterministik
src/exports/render.js     HTML dokumen
src/exports/pdf.js        Chrome/Edge headless print-to-pdf
src/exports/docx.js       penulis OOXML + ZIP sendiri
public/                   UI vanilla (ES modules, tiada build step)
data/smartpulse.db        pangkalan data (dicipta automatik)
exports/                  fail PDF/DOCX yang dijana
test/smoke.js             ujian hujung-ke-hujung
docs/                     dokumentasi dan gambar rajah
```

---

## API ringkas

| Kaedah | Laluan | Fungsi |
| --- | --- | --- |
| GET | `/api/health` | Status LLM, PDF, bilangan rekod |
| GET | `/api/meta` | Kategori, template, 11 seksyen |
| GET | `/api/dashboard` | KPI dan data dashboard |
| POST | `/api/generate` | Jana dokumen (`inputs`, `language`, `templateId`, `useLLM`) |
| GET | `/api/documents` | Senarai dokumen |
| GET/PATCH/DELETE | `/api/documents/:id` | Baca / kemas kini / padam |
| GET/POST | `/api/documents/:id/versions` | Senarai / simpan versi |
| POST | `/api/documents/:id/restore/:v` | Pulihkan versi |
| GET | `/api/documents/:id/preview` | HTML pratonton |
| POST | `/api/documents/:id/export` | `{ "format": "pdf" \| "docx" }` |
| POST | `/api/documents/:id/approval` | `{action: submit\|approve\|reject\|revise, comment}` |
| GET | `/api/documents/:id/approvals` | Sejarah tindakan kelulusan |
| POST | `/api/forecast` | Unjuran program |
| GET | `/api/forecast/overview` | Ringkasan sejarah + backtest |
| GET/POST | `/api/programmes` | Senarai / tambah rekod |
| PATCH/DELETE | `/api/programmes/:id` | Kemas kini / padam rekod |
| GET | `/api/forecasts` | Sejarah ramalan |
| POST | `/api/audit` | Audit dokumen atau fail |
| GET | `/api/audit/:id` | Laporan audit |
| GET | `/api/audits` | Senarai laporan |
| GET | `/api/audit/status` | Status modul audit |
| GET/POST | `/api/guidelines` | Garis panduan institusi |
| DELETE | `/api/guidelines/:id` | Padam garis panduan |
| GET | `/api/export/dataset.csv` | CSV semua program |
| GET | `/api/settings` | Konfigurasi runtime |

Butiran penuh dan contoh badan: [docs/api.md](docs/api.md). Pengesahan API adalah pilihan: tetapkan `SMARTPULSE_API_KEY` untuk mewajibkan header `X-API-Key` bagi panggilan bukan-loopback (workflow n8n); UI tempatan di 127.0.0.1 tidak memerlukan kunci.

---

## Ujian

```bash
npm run smoke
```

Skrip memulakan pelayan sendiri pada port 4199 dengan direktori data sementara, menjalankan seed, dan memeriksa 28 perkara: kesihatan API, penjanaan LLM/templat, medan tiada, simpan/versi/pulih, eksport DOCX dan PDF, ramalan + backtest, tambah rekod sejarah, papan pemuka, rubrik audit 30/25/25/20, laluan NOT VERIFIED, muat naik palsu ditolak, dan eksport CSV.

**Keputusan semasa: 28 lulus, 0 gagal.**

---

## Had dan nota

- Aplikasi dijalankan secara **tempatan** (satu pengguna, tiada pengesahan log masuk). Jadual `users`, `sessions` dan `activity_logs` disediakan tetapi belum dikuatkuasakan; `approval_records` kini merekod tindakan kelulusan.
- **Pengesahan API pilihan**: dengan `SMARTPULSE_API_KEY` ditetapkan, panggilan bukan-loopback mesti menyertakan `X-API-Key`. Tanpa kunci, jangan dedahkan port kepada rangkaian awam. Pengesahan pengguna (log masuk) masih belum dikuatkuasakan — lihat jadual `users`/`sessions` yang disediakan.
- Nombor halaman PDF tidak dicetak (had Chrome `--print-to-pdf`); footer dokumen dicetak pada setiap halaman.
- Kualiti kandungan bergantung pada kelengkapan input; medan kosong sengaja dibiarkan bertanda.
- Data demo adalah sintetik (deterministik) untuk demonstrasi dan pengajaran — bukan data universiti sebenar.
- Audit AI adalah nasihat; keputusan kelulusan kekal dengan manusia.
