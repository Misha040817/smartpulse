# Panduan Ujian SmartPulse

Dokumen ini menyenaraikan prosedur ujian manual, ujian automatik, dan kes ujian negatif.

**Notasi penting:** semua keputusan yang bertanda **(dijangka)** ialah hasil yang sepatutnya berlaku berdasarkan kod, tetapi **belum dijalankan** semasa dokumen ini ditulis. Hanya bahagian [4](#4-ujian-automatik-npm-run-smoke) merekod keputusan sebenar yang telah dijalankan.

---

## 1. Persediaan

```bash
cd projects/smartpulse
node -v            # perlu >= 22.5 (diuji v24.15.0)
npm install        # mammoth + pdf-parse
npm run seed       # data demo: 59 rekod program (31 bulan terakhir)
npm start          # http://127.0.0.1:4173
```

Semak kesihatan sistem:

```bash
curl -s http://127.0.0.1:4173/api/health
```

**(dijangka)** respons mengandungi `ok: true`, `llm.available` (true jika kunci API ada), `pdf.available: true` jika Chrome/Edge dijumpai, `records: 59`.

> Amaran: ujian manual menulis ke `data/smartpulse.db` sebenar. Untuk mengekalkan data demo, jalankan pelayan dengan direktori data berasingan:
> ```bash
> SMARTPULSE_DATA_DIR=./scratch/test-data SMARTPULSE_EXPORT_DIR=./scratch/test-exports PORT=4180 npm start
> ```
> (dalam git-bash Windows; gunakan `set VAR=...` dalam cmd.exe atau `$env:VAR="..."` dalam PowerShell)

---

## 2. Ujian manual antara muka

Buka `http://127.0.0.1:4173`. Setiap kes di bawah menyatakan langkah dan hasil yang **dijangka**.

### T1 — Jana dokumen dengan medan tidak lengkap
1. Buka **AI Paperwork Generator**.
2. Isi hanya *Nama program* = `Program Ujian Automatik`, pilih kategori, nyahpilih **Gunakan AI untuk menulis kandungan**.
3. Klik **Jana Kertas Kerja**.

**(dijangka)**
- 11 seksyen dipaparkan mengikut susunan 1–11.
- Seksyen yang tiada fakta mengandungi `[MAKLUMAT BELUM LENGKAP: …]`, bukan teks rekaan.
- Panel medan tiada menyenaraikan medan yang belum diisi.
- Dokumen disimpan dengan status `draft` dan 1 versi.
- Respons `generation.model` = `template-fallback`.

### T2 — Sunting dan simpan versi
1. Buka dokumen T1 → klik **Sunting** pada seksyen **Penutup**.
2. Tukar kandungan kepada `Penutup yang disunting.`
3. Klik **Simpan**.
4. Buka **Versi (n)** → klik **Simpan versi baharu (tanpa tukar kandungan)** (nota direkod sebagai `Simpan manual`).

**(dijangka)**
- Perubahan kekal selepas muat semula halaman.
- Senarai versi menunjukkan sekurang-kurangnya 2 versi (versi awal + `Simpan manual`).
- `updated_at` dokumen berubah.

### T3 — Pulihkan versi lama
1. Buka dokumen → **Versi (n)**.
2. Klik **Pulihkan** pada versi 1 dan sahkan.

**(dijangka)**
- Kandungan Penutup kembali kepada versi asal.
- Satu snapshot baharu dicipta dengan nota `Sebelum pulih ke versi 1` (jadi tiada kerja hilang).
- Bilangan versi bertambah, tidak berkurang.

### T4 — Eksport PDF
1. Buka dokumen → klik **PDF**.

**(dijangka)**
- Fail dimuat turun dari `/exports/<slug>-<cap masa>.pdf`.
- Saiz > 5 KB; dokumen A4 dengan kepala surat (template `umk-rasmi`), jadual dan footer.
- Nombor halaman tidak dicetak (had Chrome).

### T5 — Eksport DOCX
1. Buka dokumen → klik **Word**.
2. Buka fail `.docx` dalam Word atau LibreOffice.

**(dijangka)**
- Fail `.docx` sah, saiz > 2 KB.
- 11 tajuk seksyen, jadual perbelanjaan/tentatif boleh disunting.
- Tajuk dan teks tidak bertindih.

### T6 — Ramalan program
1. Buka **AI Forecasting**.
2. Pilih kategori `Bengkel / Seminar`, tarikh 30 hari akan datang, kapasiti `150`, peserta dijangka `100`, bajet `8000`.
3. Klik **Ramal**.

**(dijangka)**
- Kehadiran > 0 dan ≤ 150 (had kapasiti).
- Selang 80%: `low ≤ attendance ≤ high`.
- Kadar kehadiran antara 0.30 dan 1.08.
- Perbelanjaan dijangka > 0 dengan asas `budget` (kerana bajet diberi).
- Senarai sumber (AJK, makanan, sijil, …) dan senarai risiko dipaparkan.
- Pengesahan backtest: MAE, MAPE, dan peratus dalam selang dipaparkan.
- Rekod baharu muncul dalam **Reports** dan dalam `forecasting_results`.

### T7 — Audit dokumen tersimpan
1. Buka **AI Paperwork Audit** → pilih dokumen dari T1/T2.
2. Klik **Audit**.

**(dijangka)**
- Laporan mengandungi 4 kategori rubrik: Kelengkapan (30), Ketepatan kewangan (25), Pematuhan (25), Kualiti kandungan (20); penemuan risiko dilaporkan sebagai *override*, bukan mata markah.
- Status mengikut skor: ≥ 90 `PASS`, 70–89 `NEEDS_REVISION`, < 70 `HIGH_RISK`; penemuan `high` membatalkan PASS.
- Tanpa garis panduan dimuat naik: pematuhan `NOT VERIFIED`, hanya subtotal **/75**, tiada skor akhir atau PASS dikeluarkan.
- Setiap penemuan mempunyai kategori, keterukan, kod (`C…`, `F…`, `P…`, `T…`, `R…`), huraian, rujukan dan cadangan.
- Dokumen T1 (banyak medan tiada) dijangka mendapat `HIGH_RISK` atau `NEEDS_REVISION`.
- Status dokumen berubah: `PASS` → `submitted`, selain itu → `needs_revision`.

### T8 — Audit muat naik PDF
1. Dalam halaman Audit, pilih **Muat naik fail**, pilih kertas kerja PDF sebenar (bukan imbasan).
2. Klik **Audit**.

**(dijangka)**
- `sourceType: upload`, `sourceName` = nama fail, `documentId: null`.
- Teks diekstrak dan seksyen dikesan daripada tajuk (contoh `Objektif`, `Anggaran Perbelanjaan`).
- Jika garis panduan tiada, penemuan `P4` muncul dan skor pematuhan maksimum 15/20.

### T9 — Audit muat naik DOCX
Sama seperti T8 dengan fail `.docx`.

**(dijangka)** teks diekstrak melalui mammoth; jadual perbelanjaan yang diflattenkan masih dikesan oleh `parseBudgetRowsPlain()` jika formatnya baris-per-baris.

### T10 — Garis panduan institusi
1. Dalam halaman Audit → panel garis panduan → **Muat naik** → isi tajuk dan tampal teks (≥ 40 aksara) atau pilih fail PDF/DOCX/TXT.
2. Simpan, kemudian audit semula dokumen yang sama.
3. Padam garis panduan dan audit sekali lagi.

**(dijangka)**
- Selepas muat naik: bilangan aksara dipaparkan, `guidelineChecked: true`, dan penemuan `P5` hanya muncul jika elemen garis panduan tiada dalam dokumen.
- Tanpa garis panduan: penemuan `P4` "Pematuhan garis panduan tidak dapat disahkan" muncul, dengan penalti 0 tetapi deduksian pematuhan minimum 5 markah (skor pematuhan maksimum 15/20). Ini dinyatakan secara neutral, bukan kegagalan dokumen.
- Selepas padam: rekod hilang dari senarai dan audit kembali kepada keadaan tanpa garis panduan.

### T11 — Tambah program
1. Buka **Programme Management** → **+ Program Baharu**.
2. Isi nama, kategori, tarikh, pendaftaran `50`, kehadiran `40`.
3. Simpan.

**(dijangka)**
- Rekod muncul di atas senarai (susunan `start_at` menurun).
- `GET /api/forecast/overview` menunjukkan `totalRecords` bertambah 1.
- Rekod baharu mempunyai `source: manual`.

### T12 — Tetapan dan status sistem
1. Buka **Settings**.

**(dijangka)**
- Model LLM, base URL, ketersediaan LLM dan PDF dipaparkan.
- Kiraan program, dokumen, audit dan garis panduan sepadan dengan pangkalan data.
- Menukar tema terang/gelap berfungsi serta-merta (disimpan dalam pelayar).

---

## 3. Ujian API pantas (curl, git-bash)

```bash
BASE=http://127.0.0.1:4173

# Jana tanpa LLM
curl -s -X POST $BASE/api/generate -H 'Content-Type: application/json' \
  -d '{"language":"ms","templateId":"ringkas","useLLM":false,"inputs":{"name":"Program Ujian","category":"Ceramah / Forum"}}'

# Senarai dokumen
curl -s $BASE/api/documents

# Ramalan
curl -s -X POST $BASE/api/forecast -H 'Content-Type: application/json' \
  -d '{"category":"Bengkel / Seminar","date":"2027-06-10","venueCapacity":150,"expectedParticipants":100,"budget":8000}'

# Audit dokumen tersimpan (ganti <doc_id>)
curl -s -X POST $BASE/api/audit -H 'Content-Type: application/json' \
  -d '{"documentId":"<doc_id>","useLLM":true}'

# Eksport DOCX
curl -s -X POST $BASE/api/documents/<doc_id>/export -H 'Content-Type: application/json' \
  -d '{"format":"docx"}'
```

**(dijangka)** setiap panggilan memulangkan HTTP 200 dan JSON seperti dalam [api.md](api.md).

---

## 4. Ujian automatik `npm run smoke`

```bash
npm run smoke
```

Skrip `test/smoke.js` memulakan pelayan sendiri pada port `4199` dengan direktori data dan eksport sementara (data demo tidak disentuh), menjalankan seed, dan menguji 19 pemeriksaan.

### Keputusan sebenar (dijalankan pada Node v24.15.0, Windows)

```text
  ✓ kesihatan API
  ✓ sekurang-kurangnya 5 rekod sejarah
  ✓ meta mengandungi 11 seksyen
  ✓ jana dokumen minimum: 11 seksyen
  ✓ medan tiada dikesan
  ✓ placeholder tidak direka
  ✓ jana dokumen lengkap: tiada medan tiada
  ✓ jana dokumen: tajuk bahasa Inggeris
  ✓ suntingan disimpan
  ✓ versi bertambah
  ✓ pemulihan versi
  ✓ eksport DOCX
  ✓ eksport PDF
  ✓ ramalan: kehadiran > 0
  ✓ ramalan: selang keyakinan
  ✓ ramalan: backtest MAPE
  ✓ ramalan: cadangan sumber
  ✓ tambah rekod sejarah
  ✓ status modul audit
  ✓ papan pemuka: KPI lengkap
  ✓ papan pemuka: data carta
  ✓ audit dokumen tersimpan
  ✓ audit: rubrik 4 kategori (30/25/25/20)
  ✓ audit: tiada garis panduan → NOT VERIFIED tanpa skor akhir
  ✓ audit: penemuan mempunyai tindakan
  ✓ laporan audit disimpan
  ✓ muat naik palsu ditolak
  ✓ eksport dataset CSV

28 lulus, 0 gagal
```

**Keputusan sebenar:** suite kini lulus sepenuhnya. Semakan lapuk (`awaiting_specification`) telah dikemas kini kepada `active`, dan ujian baharu ditambah untuk papan pemuka, rubrik audit dan laluan `NOT VERIFIED`. Jalankan `npm run smoke` untuk mengesahkan semula pada mesin anda.

---

## 5. Kes ujian negatif

| # | Input | Langkah | Status dijangka | Mesej / tingkah laku dijangka |
| --- | --- | --- | --- | --- |
| N1 | Fail `.exe` atau `.zip` | `POST /api/audit` dengan `filename` + `contentBase64` | 400 | `Hanya fail PDF atau DOCX (atau TXT) diterima.` |
| N2 | Fail kosong (0 bait) | Sama seperti N1 | 400 | `Fail kosong.` |
| N3 | Fail > 8 MB | Sama seperti N1 | 400 | `Saiz fail melebihi 8 MB.` |
| N4 | PDF imbasan tanpa lapisan teks | Muat naik untuk audit | 400 | `Teks tidak dapat diekstrak daripada fail (mungkin imej imbasan). Audit memerlukan teks yang boleh dibaca.` |
| N5 | PDF dengan sambungan `.docx` | Muat naik | 400 | `Kandungan fail bukan DOCX yang sah.` (pengesanan melalui tandatangan bait) |
| N6 | Tiada kunci API | `POST /api/generate` dengan `useLLM: true` | 200 | `generation.fallback: true`, `model: template-fallback`, `reason: TIADA_KUNCI_API`; dokumen tetap dijana |
| N7 | Tiada kunci API | `POST /api/audit` | 200 | Laporan tetap terhasil daripada enjin peraturan; `meta.llmUsed: false`, `meta.llmReason: TIADA_KUNCI_API` |
| N8 | Badan bukan JSON | `POST /api/generate` dengan teks biasa | 400 | `Badan permintaan bukan JSON yang sah.` |
| N9 | Badan > 8 MB | `POST /api/generate` | 400 | `Permintaan terlalu besar.` |
| N10 | Tiada `inputs.name` | `POST /api/generate` | 400 | `Nama program diperlukan untuk menjana kertas kerja.` |
| N11 | Tiada `category` | `POST /api/forecast` | 400 | `Kategori program diperlukan.` |
| N12 | Kurang 5 rekod sejarah | `POST /api/forecast` pada pangkalan data kosong | 400 | `Data sejarah tidak mencukupi untuk unjuran (minimum 5 rekod).` |
| N13 | Kehadiran > 150% pendaftaran | `POST /api/programmes` | 400 | `Kehadiran tidak boleh melebihi 150% pendaftaran.` |
| N14 | Medan wajib program tiada | `POST /api/programmes` tanpa `registered` | 400 | `Medan "registered" diperlukan.` |
| N15 | Audit tanpa `documentId` dan tanpa fail | `POST /api/audit` `{}` | 400 | `Sediakan documentId atau fail untuk diaudit.` |
| N16 | `documentId` tidak wujud | `POST /api/audit` | 404 | `Dokumen tidak ditemui.` |
| N17 | Pratonton dokumen tidak wujud | `GET /api/documents/doc_x/preview` | 404 | Teks biasa `Tidak ditemui` |
| N18 | Garis panduan < 40 aksara | `POST /api/guidelines` | 400 | `Kandungan garis panduan terlalu ringkas.` |
| N19 | Chrome/Edge tiada | `POST /api/documents/:id/export` `{format:'pdf'}` | 500 | `Eksport PDF gagal: Pelayar Chrome/Edge tidak ditemui untuk eksport PDF.` |
| N20 | Laporan audit tidak wujud | `GET /api/audit/aud_tidak_wujud` | 404 | `Laporan audit tidak ditemui.` |
| N21 | Dokumen tidak wujud | `GET /api/documents/doc_x` | 404 | `Dokumen tidak ditemui.` |
| N22 | Laluan API tidak wujud | `GET /api/tiada` | 404 | `Laluan tidak ditemui.` |

**Catatan N8/N9:** `readBody()` membaling `Error` biasa, dan pengendali global dalam `server.js` memulangkan status **500** untuk semua ralat yang tidak dikendalikan. Secara semantik, input klien yang salah sepatutnya 400. Ini dicatat sebagai percanggahan kecil, bukan diubah dalam kerja dokumentasi.

**Catatan N6:** jika `.env` tiada tetapi pemboleh ubah `DEEPSEEK_API_KEY` wujud dalam store kunci Hermes mesin ini (`%LOCALAPPDATA%\hermes\.env`), LLM dianggap tersedia. Untuk menguji N6 dengan betul, jalankan pelayan dengan `HERMES_HOME` yang kosong dan tanpa `.env`.

---

## 6. Jadual ringkasan hasil dijangka

| Kes | Titik akhir | Kriteria lulus |
| --- | --- | --- |
| T1/T2/T3 | `/api/generate`, `PATCH`, `/versions`, `/restore` | 11 seksyen, medan tiada dikesan, versi bertambah dan boleh dipulihkan |
| T4/T5 | `/api/documents/:id/export` | PDF > 5 KB, DOCX > 2 KB, fail boleh dibuka |
| T6 | `/api/forecast` | Kehadiran dalam [0, kapasiti], selang mengandungi unjuran, backtest dipaparkan |
| T7/T8/T9 | `/api/audit` | Rubrik 5 kategori, skor 0–100, status mengikut ambang, penemuan lengkap |
| T10 | `/api/guidelines` | Penemuan `P4` dan had 15/20 tanpa garis panduan; `guidelineChecked: true` selepas muat naik |
| T11 | `/api/programmes` | Rekod baharu kelihatan, `totalRecords` bertambah |
| T12 | `/api/settings` | Konfigurasi dan kiraan sepadan |
| Smoke | `npm run smoke` | 18/19 lulus pada kod semasa; 19/19 selepas pembetulan pemeriksaan status audit |

---

## 7. Templat laporan ujian

```text
Tarikh            :
Versi Node        :
Sistem operasi    :
Chrome/Edge       :
Kunci API LLM     : ada / tiada
Data              : seed baharu / sedia ada

Keputusan:
T1  [ ] lulus  [ ] gagal   nota:
...
Smoke              : __ lulus, __ gagal

Penyimpangan:
- ...
```

---

## 8. Ujian yang belum diliputi

- Pengesahan log masuk dan peranan pengguna (`users`, `sessions` belum digunakan).
- Rekod kelulusan (`approval_records` belum digunakan).
- Ujian beban atau konkurensi tulis.
- Ujian pelayar automatik (Playwright/Cypress) — tiada dalam projek.
- Ujian unit bagi `forecast.js` dan `audit.js` — hanya `_internal` dieksport untuk diagnostik.

---

## 9. Isu yang diketahui (belum dibaiki)

Isu ini ditemui semasa menyemak kod untuk dokumentasi. Kod sumber tidak diubah.

| # | Isu | Kesan | Pembetulan yang dicadangkan |
| --- | --- | --- | --- |
| 1 | Semakan `awaiting_specification` dalam `test/smoke.js` | ✅ Selesai — jangkaan dikemas kini; suite kini 28/28 |
| 2 | `PATCH /api/documents/:id` menolak `approved` | ✅ Selesai — senarai putih status diluaskan; perubahan direkod dalam `approval_records` |
| 3 | `POST /api/programmes` mengabaikan `date` | ✅ Selesai — `start_at` atau `date` diterima |
| 4 | Badan bukan JSON / terlalu besar → 500 | ✅ Selesai — kini 400 |
| 5 | `audit_reports` ditakrif dua kali dalam `src/db.js` | ✅ Selesai — takrifan placeholder dibuang |
| 6 | `audit_findings` ditulis tetapi tidak dibaca | ✅ Selesai — `GET /api/audit/:id` membaca jadual (fallback JSON) |
| 7 | `X-API-Key` dihantar oleh n8n tetapi tidak disemak | ✅ Selesai — `SMARTPULSE_API_KEY` pilihan untuk panggilan bukan-loopback |
| 8 | Butang kelulusan tidak menulis `approval_records` | ✅ Selesai — `POST /api/documents/:id/approval` + rekod + versi |
