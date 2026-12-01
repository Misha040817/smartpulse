# Seni Bina SmartPulse

**Generate. Predict. Audit.** — sistem perancangan program dan audit kertas kerja untuk universiti dan persatuan pelajar.

Dokumen ini menerangkan bagaimana sistem dibina hari ini: komponen sebenar, aliran data, keputusan reka bentuk dan hadnya. Semua rujukan fail adalah kepada kod dalam repositori ini.

![Seni bina SmartPulse](diagrams/architecture.svg)

---

## 1. Ringkasan dalam satu perenggan

SmartPulse ialah satu aplikasi Node.js yang menjalankan pelayan HTTP sendiri (`server.js`) tanpa framework, menyimpan data dalam SQLite melalui `node:sqlite`, dan memanggil DeepSeek API (format OpenAI) untuk menjana dan menyemak teks. Tiga modul enjin — penjana kertas kerja, ramalan kehadiran, dan audit kertas kerja — ialah fungsi JavaScript biasa yang dipanggil terus oleh lapisan HTTP. Antara muka pengguna ialah HTML/CSS/JS vanilla yang dihidang oleh pelayan yang sama; tiada build step dan tiada proses berasingan.

---

## 2. Prinsip reka bentuk

1. **Nombor dikira oleh kod, bukan oleh LLM.** Ramalan kehadiran, jumlah bajet, skor audit dan senarai medan tiada semuanya dikira secara deterministik. LLM hanya menulis atau menyemak teks.
2. **Jangan reka fakta.** Medan yang tidak diberi ditanda `[MAKLUMAT BELUM LENGKAP: …]`, bukan diisi dengan andaian.
3. **Satu proses, satu pangkalan data.** Tiada Redis, tiada queue, tiada perkhidmatan mikro. Semua keadaan berada dalam `data/smartpulse.db` dan folder `exports/`.
4. **Boleh diaudit.** Setiap keputusan model ramalan boleh dijelaskan (faktor asas, faktor bulan, faktor hari, had kapasiti), dan setiap laporan audit menyimpan rubrik serta penemuan yang menghasilkan skor.

---

## 3. Komponen

| Komponen | Fail | Tanggungjawab |
| --- | --- | --- |
| Pelayan HTTP | `server.js` | Router regex sendiri, parse JSON, hidang fail statik `public/`, muat turun `/exports/*`, orkestrasi semua modul |
| Pangkalan data | `src/db.js` | Skema SQLite (`node:sqlite`), migrasi ringan (`ALTER TABLE`), view, helper `uid`/`nowIso`/`allProgrammes` |
| Klien LLM | `src/llm.js` | Panggilan `POST /chat/completions` dengan `response_format: json_object`, pemuatan `.env` |
| Modul 1 — penjana | `src/generator.js` | Fakta → prompt → normalisasi 11 seksyen, pengiraan medan tiada, fallback templat |
| Modul 2 — ramalan | `src/forecast.js` | Model statistik, unjuran, risiko, sumber, backtest leave-one-out |
| Modul 3 — audit | `src/audit.js` | Enjin peraturan (kelengkapan, kewangan, pematuhan, kandungan, risiko) + LLM advisory + rubrik |
| Pengekstrakan dokumen | `src/extract.js` | Mengesan jenis fail, mengekstrak teks (mammoth / pdf-parse), sanitasi prompt injection |
| Render dokumen | `src/exports/render.js` | HTML dokumen untuk pratonton, cetak dan eksport |
| Eksport PDF | `src/exports/pdf.js` | Chrome/Edge headless `--print-to-pdf` |
| Eksport DOCX | `src/exports/docx.js` | Penulis OOXML + ZIP sendiri (zlib, CRC32) |
| Data demo | `src/seed.js` | 59 rekod program sintetik dalam 31 bulan terakhir (bergantung pada tarikh semasa), deterministik |
| Antara muka | `public/index.html`, `public/js/*`, `public/css/app.css` | 8 paparan, tema terang/gelap, graf SVG sendiri |
| Ujian | `test/smoke.js` | Ujian hujung-ke-hujung pada pelayan dan pangkalan data berasingan |

---

## 4. Aliran data

### 4.1 Menjana kertas kerja (`POST /api/generate`)

1. `server.js` membaca badan permintaan dan menyahkan `inputs.name` (wajib).
2. `generateDocument()` mengira medan tiada (`computeMissing`) **sebelum** LLM dipanggil.
3. Jika `useLLM` palsu atau tiada kunci API → `fallbackSections()` menghasilkan draf daripada fakta pengguna sahaja.
4. Jika tidak, `factSheet()` membina senarai fakta, `chatJSON()` memanggil DeepSeek, dan `normaliseSections()` memaksa 11 seksyen mengikut susunan tetap.
5. Dokumen disimpan dalam `documents`; satu baris `document_versions` dicipta sebagai versi 1.
6. Setiap panggilan LLM direkod dalam `llm_logs` (model, tempoh, token, ralat).

### 4.2 Menyunting dan versi (`PATCH /api/documents/:id`)

`PATCH` menggantikan `sections`/`inputs`, mengira semula medan tiada, dan — jika `createVersion: true` — menyimpan snapshot ke `document_versions` dengan nombor versi seterusnya. `POST /api/documents/:id/restore/:version` menyimpan snapshot keadaan semasa terlebih dahulu, kemudian memulihkan kandungan versi lama. Tiada versi hilang secara senyap.

### 4.3 Ramalan (`POST /api/forecast`)

1. Semua rekod `programmes` dibaca dan ditapis (`registered > 0`, `attended ≤ 1.5 × registered`).
2. `buildModel()` mengira kadar kehadiran global dan per kategori dengan pemberat resensi (half-life 24 bulan), faktor bulan dan faktor hari yang dikawal-susut ke arah 1.0.
3. `predict()` menggunakan kadar asas × faktor bulan × faktor hari, kemudian mengehadkan kepada kapasiti tempat jika perlu.
4. `backtest()` menjalankan leave-one-out ke atas setiap rekod untuk MAE, MAPE dan peratus kehadiran sebenar dalam selang 80%.
5. Hasil penuh disimpan dalam `forecasting_results` dengan id `fc_…`.

### 4.4 Audit (`POST /api/audit`)

1. Sumber dokumen: `documentId` (dokumen tersimpan) **atau** `filename` + `contentBase64` (PDF/DOCX/TXT).
2. Untuk muat naik: `validateUpload()` menyemak saiz (≤ 8 MB) dan tandatangan fail; `extractText()` mengekstrak teks; teks < 40 aksara ditolak.
3. `runAudit()` membentuk dokumen (`documentShape` / `sectionsFromText`), menjalankan semakan peraturan, menyalin teks untuk LLM selepas `sanitizeForLLM()`, kemudian meminta penemuan advisory (maksimum 5).
4. Skor rubrik dikira: kelengkapan 30, ketepatan kewangan 25, pematuhan 25, kualiti kandungan 20; penemuan risiko bertindak sebagai override. Status: ≥ 90 `PASS`, 70–89 `NEEDS_REVISION`, < 70 `HIGH_RISK`. Jika tiada garis panduan institusi, pematuhan `NOT VERIFIED` dan hanya subtotal /75 dilaporkan (tiada skor akhir atau PASS).
5. Laporan disimpan dalam `audit_reports`; setiap penemuan juga ditulis ke `audit_findings`.
6. Jika dokumen berasal dari SmartPulse, status dokumen dikemas kini (`PASS` → `submitted`, selain itu `needs_revision`).

### 4.5 Eksport (`POST /api/documents/:id/export`)

HTML dokumen dijana oleh `render.js` (untuk cetak). PDF dihasilkan oleh Chrome/Edge headless ke folder `exports/`; DOCX dihasilkan oleh penulis OOXML sendiri. Respons mengandungi `file`, `url` (`/exports/<fail>`) dan `bytes`. Server menghidang fail tersebut dengan `Content-Disposition: attachment`.

---

## 5. Keputusan reka bentuk dan kesannya

### 5.1 Node.js, bukan Python/FastAPI

**Keputusan:** seluruh sistem ditulis dalam Node.js (ESM) dengan pelayan HTTP terbina dalam.

**Sebab:** persekitaran projek ini tidak menyediakan Python yang lengkap — `python3` ada (3.14.9) tetapi **tiada `pip`**, jadi kebergantungan seperti FastAPI, uvicorn, scikit-learn, pandas atau reportlab tidak boleh dipasang dan diuji. Node.js ≥ 22.5 sudah tersedia dan membawa `node:sqlite`, `node:http`, `node:crypto`, `node:zlib` — cukup untuk pangkalan data, pelayan, pengecaman fail dan penulisan DOCX tanpa memasang apa-apa.

**Kesan positif:**
- Satu runtime, satu `npm install` kecil (hanya `mammoth` dan `pdf-parse`), tiada venv.
- Frontend dan backend berkongsi bahasa; modul `public/js/markdown.js` digunakan semula oleh penjana DOCX.
- Masa mula pantas dan penggunaan memori rendah (sesuai untuk demo dalam kelas).

**Had:**
- Tiada ekosistem ML. Model ramalan ditulis sendiri (lihat 5.4), bukan dilatih dengan scikit-learn/ XGBoost.
- `node:sqlite` masih dilabel eksperimen dalam Node; API-nya stabil untuk kegunaan ini tetapi bukan jaminan jangka panjang.
- Tiada pengendalian konkurensi lanjutan: satu proses, satu sambungan SQLite (WAL membantu pembacaan serentak, tetapi ini bukan sistem berbilang pengguna).

### 5.2 `node:sqlite` dan bukan ORM

**Keputusan:** `DatabaseSync` dengan SQL tulen dan `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`.

**Kesan:** skema jelas dan mudah dibaca; tiada lapisan abstraksi yang perlu dipelajari. Migrasi dilakukan dengan `ALTER TABLE … ADD COLUMN` dalam `src/db.js` supaya pangkalan data lama terus berfungsi.
**Had:** tiada pemetaan jenis automatik; JSON disimpan sebagai `TEXT` dan di-parse di tepi (`parse()` dalam `server.js`). Pertanyaan kompleks perlu ditulis tangan.

### 5.3 LLM hanya untuk teks

**Keputusan:** LLM dipanggil dengan `response_format: { type: 'json_object' }` dan suhu rendah (0.2–0.35). Semua pengiraan, pengesahan dan penilaian struktur dilakukan oleh kod.

**Kesan:** output boleh diulang dan disemak; jika LLM gagal, aplikasi masih menghasilkan dokumen templat dan audit berasaskan peraturan. `llm_logs` menyimpan kegagalan untuk siasatan.
**Had:** kualiti prosa bergantung pada model; `max_tokens` 4096 untuk penjanaan dan 1200 untuk audit boleh memotong dokumen yang sangat panjang.

### 5.4 Model ramalan tulisan sendiri (tiada scikit-learn)

**Keputusan:** model statistik ringkas dalam `src/forecast.js`:

```
kadar asas kategori (berwajaran resensi, half-life 24 bulan)
× faktor bulan (kawalan-susut, had 0.6–1.35)
× faktor hari (kawalan-susut, had 0.85–1.15)
→ dihadkan oleh kapasiti tempat
```

**Sebab:** tiada Python/pip untuk melatih atau menyimpan model pembelajaran mesin; data sejarah juga kecil (kira-kira 59 rekod demo).

**Kesan:** setiap nombor boleh dijelaskan kepada pengguna, tiada fail model, tiada masa latihan, dan backtest leave-one-out (MAE, MAPE, liputan selang 80%) dijalankan pada setiap permintaan overview.
**Had:** model tidak menangkap interaksi bukan linear, kesan promosi, atau trend jangka panjang; ia bergantung pada kategori yang mempunyai sekurang-kurangnya 3 rekod sebelum faktor kategori digunakan (jika tidak, kadar global digunakan dan risiko dinaikkan).

### 5.5 PDF melalui Chrome/Edge headless

**Keputusan:** `spawn` pelayar dengan `--headless=new --print-to-pdf=<path mutlak>`, profil pengguna unik setiap render, dan pengesahan saiz fail (> 1 KB).

**Kesan:** tipografi dan jadual Markdown dipaparkan sama seperti pratonton; tiada kebergantungan PDF library.
**Had:** Chrome/Edge mesti ada pada mesin; nombor halaman tidak dicetak; setiap eksport mengambil masa ~4 saat (virtual time budget).

### 5.6 DOCX ditulis sendiri

**Keputusan:** `src/exports/docx.js` membina `[Content_Types].xml`, `document.xml`, styles dan header, kemudian membungkusnya dalam ZIP menggunakan `zlib.deflateRawSync` dan CRC32 sendiri.

**Kesan:** tiada `docx` npm; fail boleh dibuka dalam Word/LibreOffice.
**Had:** sokongan terhad kepada ciri yang digunakan dokumen ini (perenggan, jadual, tajuk, header/footer ringkas). Bukan pengganti pustaka DOCX umum.

### 5.7 Frontend vanilla

**Keputusan:** ES modules tanpa bundler, router hash (`#/dashboard`, `#/generate`, …), dan graf SVG dalam `public/js/charts.js`.

**Kesan:** tiada build step, mudah dibaca pelajar, dan boleh dihidang oleh pelayan yang sama.
**Had:** tiada pengurusan keadaan berpusat yang canggih; setiap paparan mengambil data sendiri melalui `api.js`.

---

## 6. Teknologi sebenar

| Lapisan | Teknologi | Versi / nota |
| --- | --- | --- |
| Runtime | Node.js (ESM) | `>= 22.5`, diuji v24.15.0 |
| Pelayan | `node:http` | Router regex sendiri, tiada Express |
| Pangkalan data | `node:sqlite` (`DatabaseSync`) | Fail `data/smartpulse.db`, WAL |
| LLM | DeepSeek API (OpenAI-compatible) | `deepseek-chat` lalai; `deepseek-flash` disokong melalui `SMARTPULSE_LLM_MODEL` |
| Pengekstrakan | `mammoth` ^1.13.0, `pdf-parse` ^2.4.5 | DOCX dan PDF |
| PDF | Chrome / Edge headless | `--print-to-pdf` |
| DOCX | OOXML + ZIP sendiri | `node:zlib`, CRC32 |
| Frontend | HTML, CSS, JS vanilla | ES modules, tiada build step |
| Ujian | `node:test`-style skrip sendiri | `npm run smoke` (`test/smoke.js`) |

Tiada Tailwind, React, Vue, Express, Prisma, TypeORM, Redis atau Docker dalam projek ini.

---

## 7. Struktur folder sebenar

```text
smartpulse/
├─ server.js                 # pelayan HTTP + semua laluan /api
├─ package.json              # skrip: start, seed, seed:add, smoke
├─ .env.example              # templat konfigurasi LLM
├─ data/
│  └─ smartpulse.db          # SQLite (dicipta automatik)
├─ exports/                  # PDF/DOCX yang dijana
├─ src/
│  ├─ db.js                  # skema, migrasi, view
│  ├─ llm.js                 # klien DeepSeek + pemuat .env
│  ├─ generator.js           # Modul 1
│  ├─ forecast.js            # Modul 2
│  ├─ audit.js               # Modul 3
│  ├─ extract.js             # ekstraksi PDF/DOCX + sanitasi
│  ├─ seed.js                # data demo deterministik
│  └─ exports/
│     ├─ render.js           # HTML dokumen
│     ├─ pdf.js              # Chrome/Edge headless
│     └─ docx.js             # penulis OOXML + ZIP
├─ public/
│  ├─ index.html             # cangkerang UI + 8 menu
│  ├─ css/app.css
│  └─ js/
│     ├─ api.js, app.js, store.js, ui.js, charts.js, markdown.js
│     └─ views/              # dashboard, generate, forecast, audit,
│                            # programmes, documents, document, history,
│                            # reports, settings
├─ test/smoke.js             # ujian hujung-ke-hujung
└─ docs/                     # dokumentasi ini
```

---

## 8. Penjelasan modul

### Modul 1 — Penjana Kertas Kerja AI (`src/generator.js`)
Menghasilkan 11 seksyen tetap: Tajuk, Latar Belakang, Pengenalan, Objektif, Tarikh/Masa/Tempat, Kumpulan Sasaran, Tentatif, Jawatankuasa, Anggaran Perbelanjaan, Impak, Penutup. Tiga template: `umk-rasmi`, `kelab-persatuan`, `ringkas`. Dwibahasa BM/EN. Jika LLM tiada, `fallbackSections()` membina dokumen daripada fakta pengguna dan menanda medan yang tiada.

### Modul 2 — Ramalan (`src/forecast.js`)
Input: kategori, tarikh, kapasiti tempat, peserta dijangka, bajet. Output: kehadiran, kadar kehadiran, selang 80%, perbelanjaan (asas bajet atau kos per peserta), penggunaan kapasiti, tahap dan skor risiko, keyakinan, pemacu, sumber, risiko, perbandingan, maklumat model dan pengesahan backtest.

### Modul 3 — Audit (`src/audit.js`)
Enjin peraturan menyemak kelengkapan (11 seksyen, fakta wajib, pemegang tempat, anggaran perbelanjaan), kewangan (jumlah vs butiran, item berganda, kos unit sifar, kos per peserta vs sejarah), pematuhan (susunan seksyen, nombor rujukan, blok tandatangan, garis panduan institusi), kandungan (ayat berulang, objektif tidak boleh diukur, panjang, campuran bahasa) dan risiko (kewangan, dokumentasi, operasi, penyertaan melalui modul ramalan). LLM menambah maksimum 5 penemuan advisory dan teks tidak pernah dianggap arahan (sanitasi + prompt tegas). **Audit bersifat nasihat; kelulusan manusia diperlukan.**

### Modul sokongan
- **Eksport**: `render.js` → `pdf.js` (Chrome) atau `docx.js` (OOXML).
- **Pengekstrakan**: `extract.js` mengesan PDF/DOCX/TXT melalui tandatangan bait, bukan hanya sambungan fail.
- **UI**: `public/js` memanggil `api.js`; `charts.js` melukis graf SVG tanpa pustaka.
- **Data demo**: `seed.js` menjana rekod deterministik supaya demo boleh diulang.

---

## 9. Had dan risiko yang diketahui

| Had | Kesan |
| --- | --- |
| Tiada pengesahan log masuk | `users`/`sessions` disediakan tetapi tidak digunakan; sesiapa yang boleh mencapai port boleh menggunakan sistem. Jalankan pada `127.0.0.1`. |
| Satu pengguna | Tiada pengasingan data mengikut pemilik; `documents.owner_id` tidak diisi. |
| Tiada kawalan akses API | Server tidak menyemak `X-API-Key` atau token. Jika didedahkan melalui proksi, tambah pengesahan terlebih dahulu. |
| SQLite satu penulis | Beban tulis serentak tinggi memerlukan PostgreSQL. |
| JSON dalam lajur TEXT | Tidak boleh ditanya dengan SQL tanpa `json_extract`. |
| Chrome diperlukan untuk PDF | Tanpa Chrome/Edge, eksport PDF gagal dengan ralat 500 yang jelas. |
| Nombor halaman PDF | Tidak dicetak (had Chrome `--print-to-pdf`). |
| Data demo sintetik | Bukan data sebenar universiti; jangan gunakan untuk keputusan sebenar. |

---

## 10. Dokumen berkaitan

- [DFD](diagrams/dfd.svg) — entiti, proses, stor data
- [ERD](erd.md) dan [gambar rajah ERD](diagrams/erd.svg)
- [Ujian manual dan automatik](testing.md)
- [Rujukan API](api.md)
- [Pemasangan](installation.md)
- [Reka bentuk workflow n8n](n8n-workflows.md)
