# Pemasangan dan Konfigurasi

Panduan ini menerangkan cara memasang, menjalankan dan menyelesaikan masalah SmartPulse pada mesin pembangun.

---

## 1. Keperluan

| Keperluan | Versi / nota |
| --- | --- |
| Node.js | **≥ 22.5**; diuji pada **v24.15.0** |
| npm | Disertakan bersama Node (diuji npm 11.12.1) |
| Chrome atau Edge | Untuk eksport PDF sahaja (ditemui automatik) |
| Kunci API LLM | Pilihan. Tanpa kunci, sistem berjalan dalam mod templat |
| Sistem operasi | Windows 10/11 (diuji), Linux dan macOS disokong oleh kod PDF |

`node:sqlite` diperkenalkan pada Node 22.5.0. Pada Node **22.5–22.12** ia memerlukan flag `--experimental-sqlite`; mulai **22.13** dan **23.4+** flag tidak lagi diperlukan (masih dilabel eksperimen/RC). Jika anda menggunakan Node 22.5–22.12, jalankan `NODE_OPTIONS=--experimental-sqlite npm start`.

Semak versi:

```bash
node -v
npm -v
```

---

## 2. Langkah pemasangan

```bash
cd projects/smartpulse

# 1. Pasang kebergantungan yang dikunci dalam package-lock.json
npm ci

# 2. (Pilihan) Konfigurasi LLM
cp .env.example .env
#   edit .env dan isi SMARTPULSE_LLM_API_KEY

# 3. Isi data demo sintetik
npm run seed

# 4. Jalankan pelayan
npm start
```

Buka `http://127.0.0.1:4173`.

Output permulaan yang **dijangka**:

```text
  SmartPulse · Generate. Predict. Audit.
  → http://127.0.0.1:4173
  LLM: deepseek-chat (https://api.deepseek.com)
  PDF: Chrome/Edge sedia
  Rekod sejarah: <jumlah data sintetik>
```

Jika baris LLM memaparkan `TIADA KUNCI API — mod templat`, aplikasi tetap berfungsi; penjanaan menggunakan templat dan audit menggunakan enjin peraturan sahaja.

### Skrip npm

| Arahan | Kesan |
| --- | --- |
| `npm start` | Jalankan `server.js` pada `PORT` (lalai 4173) |
| `npm run seed` | Padam dan isi semula data demo (`src/seed.js --force`) — **data program sedia ada diganti** |
| `npm run seed:add` | Isi data demo hanya jika jadual `programmes` kosong |
| `npm run smoke` | Ujian hujung-ke-hujung pada port 4199 dengan data sementara |
| `npm run test:public-demo` | Semak dashboard awam baca sahaja dan sekatan API |

> `npm run seed` mengosongkan jadual `programmes` sahaja; dokumen, audit dan garis panduan tidak dipadam. Untuk reset penuh, lihat §6.

Skema SQLite dan migrasi asas dijalankan secara automatik oleh `src/db.js` semasa aplikasi mula. `npm run seed:add` memasukkan rekod demo sintetik hanya apabila jadual program kosong.

### Demo web awam percuma di Render

Blueprint di [render.yaml](../render.yaml) menyediakan demo dashboard awam di rantau Singapura:

1. Log masuk atau daftar di [Render](https://dashboard.render.com/).
2. Pilih **New + → Blueprint**, sambungkan akaun GitHub jika diminta, dan pilih `Misha040817/smartpulse` pada branch `main`.
3. Semak Blueprint `smartpulse-demo` dan pilih **Apply** untuk membina servis.
4. Apabila deploy selesai, buka URL `onrender.com` yang dipaparkan pada halaman servis Render. Subdomain mungkin berbeza jika nama servis sudah digunakan.

Render menggunakan Node.js, `npm ci`, seed data sintetik semasa mula, dan health check `/api/health`. Tiada kunci LLM diperlukan. GitHub Actions menjalankan kedua-dua smoke test; Render hanya deploy commit `main` selepas checks lulus.

**Had yang disengajakan:** `SMARTPULSE_PUBLIC_DEMO=true` hanya menyajikan snapshot dashboard baca sahaja di `/`; endpoint health dibenarkan untuk pemantauan, manakala API data, eksport, aset aplikasi interaktif dan semua laluan tulis disekat. Ini mengelakkan pelawat awam mengubah demo. Ciri penuh penjana, audit, ramalan dan pengurusan data tersedia dengan `npm start` secara tempatan, bukan pada demo awam.

Render Free sesuai untuk demo, bukan data sebenar: servis boleh tidur selepas tidak aktif dan sistem fail termasuk SQLite tidak kekal selepas tidur, mula semula atau deploy. Seed sintetik berjalan pada setiap mula, jadi dashboard diisi semula secara automatik tetapi sebarang perubahan setempat tidak disimpan. Untuk menyimpan data, gunakan hos berbayar dengan storan berterusan; SQLite pada satu cakera juga mengehadkan penskalaan kepada satu instance. Jangan letak data peribadi atau kunci rahsia dalam demo awam.

---

## 3. Konfigurasi `.env`

Salin `.env.example` kepada `.env` dalam folder projek. Fail dibaca oleh `src/llm.js` menggunakan `process.cwd()` — jalankan `npm start` dari folder projek.

| Pemboleh ubah | Lalai | Keterangan |
| --- | --- | --- |
| `SMARTPULSE_LLM_API_KEY` | (kosong) | Kunci API DeepSeek atau pembekal serasi OpenAI |
| `SMARTPULSE_API_KEY` | (tidak ditetapkan) | Pengesahan API pilihan untuk permintaan bukan-loopback; tetapkan sebelum menggunakan LAN atau terowong |
| `SMARTPULSE_PUBLIC_DEMO` | `false` | Jika `true`, hidangkan snapshot dashboard baca sahaja dan sekat semua laluan lain kecuali health check |
| `SMARTPULSE_LLM_BASE_URL` | `https://api.deepseek.com` | Asas URL; kod menambah `/chat/completions` |
| `SMARTPULSE_LLM_MODEL` | `deepseek-chat` | Contoh lain: `deepseek-flash` |
| `OPENAI_BASE_URL` / `OPENAI_MODEL` | — | Alternatif jika `.env` menggunakan nama OpenAI |
| `PORT` | `4173` | Port pelayan |
| `HOST` | `127.0.0.1` | Antara muka ikatan; jangan tukar kepada `0.0.0.0` tanpa pengesahan |
| `CHROME_PATH` | (auto) | Laluan penuh kepada `chrome.exe` atau `msedge.exe` |
| `SMARTPULSE_DATA_DIR` | `./data` | Lokasi fail `smartpulse.db` (berguna untuk ujian) |
| `SMARTPULSE_EXPORT_DIR` | `./exports` | Lokasi PDF/DOCX yang dijana |

**Penting untuk akses LAN atau terowong:** `--lan` hanya mengikat pelayan kepada semua antara muka rangkaian; ia tidak mengaktifkan pengesahan. Tetapkan `SMARTPULSE_API_KEY` kepada rahsia rawak yang unik sebelum mendedahkan aplikasi. Permintaan API bukan-loopback (kecuali `/api/health`) mesti menghantar header `X-API-Key`. Tanpa nilai ini, API tidak disahkan. Simpan kunci hanya dalam `.env` tempatan atau pengurus rahsia platform — jangan commit.

Klien API seperti n8n boleh menghantar `X-API-Key`, tetapi UI web terbina dalam tidak menambah header itu. Oleh itu, UI hanya boleh digunakan dari localhost apabila kunci API aktif. Jangan dedahkan UI melalui terowong awam tanpa lapisan log masuk atau proksi terautentikasi.

Contoh `.env`:

```dotenv
SMARTPULSE_LLM_BASE_URL=https://api.deepseek.com
SMARTPULSE_LLM_MODEL=deepseek-chat
SMARTPULSE_LLM_API_KEY=sk-xxxxxxxxxxxxxxxx
# PORT=4173
# HOST=127.0.0.1
# CHROME_PATH=C:/Program Files/Google/Chrome/Application/chrome.exe
```

**Urutan keutamaan kunci API** (dalam `src/llm.js`):

1. `SMARTPULSE_LLM_API_KEY` daripada `.env`
2. `DEEPSEEK_API_KEY` daripada `.env`
3. `DEEPSEEK_API_KEY` atau `OPENROUTER_API_KEY` daripada store kunci Hermes pada mesin (`%LOCALAPPDATA%\hermes\.env`, boleh diubah dengan `HERMES_HOME`)

Langkah 3 ialah kemudahan untuk mesin demo ini. Pada mesin lain, isi `.env` secara eksplisit supaya tingkah laku dapat diramal. **Jangan commit `.env`** — ia sudah disenaraikan dalam `.gitignore`.

---

## 4. Nota Windows (bash / git-bash)

Shell lalai dalam projek ini ialah git-bash (MSYS). Perbezaan penting:

| Perkara | git-bash | PowerShell | cmd.exe |
| --- | --- | --- | --- |
| Set pemboleh ubah sementara | `PORT=4180 npm start` | `$env:PORT="4180"; npm start` | `set PORT=4180 && npm start` |
| Laluan | `/c/Users/User/projects/smartpulse` | `C:\Users\User\projects\smartpulse` | sama |
| Salin fail | `cp .env.example .env` | `Copy-Item .env.example .env` | `copy .env.example .env` |
| Lihat fail | `cat server.log` | `Get-Content server.log` | `type server.log` |

- Laluan Windows dengan ruang (contoh `C:/Program Files/...`) mesti dipetik dalam `CHROME_PATH` jika terdapat ruang; dalam `.env` tulis tanpa petikan dan gunakan garis miring ke hadapan: `CHROME_PATH=C:/Program Files/Google/Chrome/Application/chrome.exe`.
- Alat natif (node, npm) menerima laluan gaya `C:/...`; laluan gaya `/c/...` hanya berfungsi untuk arahan shell.
- Jika port 4173 digunakan oleh proses lain, lihat §5.
- Windows Defender atau antivirus boleh melambatkan permulaan Chrome headless kali pertama; eksport PDF mungkin mengambil 5–10 saat.

---

## 5. Penyelesaian masalah

### Port sudah digunakan (`EADDRINUSE`)

Gejala: `Error: listen EADDRINUSE: address already in use 127.0.0.1:4173`.

```bash
# git-bash: cari proses yang memegang port
netstat -ano | grep 4173
# kemudian hentikan (ganti <PID>)
taskkill //PID <PID> //F

# atau jalankan di port lain
PORT=4180 npm start
```

### Chrome/Edge tidak dijumpai

Gejala: eksport PDF memulangkan HTTP 500 `Eksport PDF gagal: Pelayar Chrome/Edge tidak ditemui untuk eksport PDF.` dan `/api/health` menunjukkan `pdf.available: false`.

Kod mencari lokasi berikut mengikut urutan:

```text
%CHROME_PATH%
C:/Program Files/Google/Chrome/Application/chrome.exe
C:/Program Files (x86)/Google/Chrome/Application/chrome.exe
C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe
C:/Program Files/Microsoft/Edge/Application/msedge.exe
/usr/bin/google-chrome, /usr/bin/chromium
/Applications/Google Chrome.app/Contents/MacOS/Google Chrome
```

Semak laluan sebenar dan tetapkan dalam `.env`:

```bash
ls "/c/Program Files/Google/Chrome/Application/chrome.exe"
```

Jika Chrome dipasang pada pemacu lain, tetapkan `CHROME_PATH` kepada laluan penuh. Mulakan semula pelayan selepas mengubah `.env` (nilai dibaca semasa proses bermula).

### Eksport PDF kosong atau tamat masa

- Kod menggunakan profil pengguna unik setiap render untuk mengelakkan konflik kunci Chrome; jangan jalankan dua eksport serentak pada mesin yang sangat perlahan.
- Jika PDF < 1 KB, kod memulangkan ralat `PDF tidak dijana (fail kosong).` Cuba jalankan Chrome secara manual untuk memastikan ia boleh dimulakan.
- Had masa lalai 45 saat; mesin yang sangat perlahan mungkin memerlukan pelayar yang lebih ringan.

### Tiada kunci API (`TIADA_KUNCI_API`)

- Penjanaan mengembalikan `generation.fallback: true` dan model `template-fallback` — ini bukan ralat.
- Audit tetap berjalan dengan enjin peraturan; `meta.llmUsed` = `false`.
- Semak `GET /api/health` → `llm.available`.
- Jika kunci ada tetapi masih gagal, `llm_logs` menyimpan mesej ralat (jadual ini boleh dibaca dengan `sqlite3` atau Node):

```bash
node -e "const{DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('data/smartpulse.db');console.table(db.prepare('SELECT ok,model,duration_ms,error,created_at FROM llm_logs ORDER BY id DESC LIMIT 5').all())"
```

### `Cannot find module 'mammoth'` atau `'pdf-parse'`

```bash
npm install
```

Jika muat naik DOCX/PDF memulangkan `Pengekstrak PDF tidak tersedia. Jalankan npm install.`, kebergantungan belum dipasang atau `node_modules` rosak — padam `node_modules` dan jalankan `npm install` semula.

### Pangkalan data terkunci (`SQLITE_BUSY`)

- Hanya satu proses patut menulis pada satu masa. Pastikan tiada `npm run smoke` atau pelayan kedua masih berjalan.
- Jangan padam `data/smartpulse.db-wal` atau `-shm` semasa pelayan berjalan.

### Ralat `node:sqlite` tidak dijumpai

- Pastikan Node ≥ 22.5.
- Pada Node 22.5–22.12, jalankan dengan `NODE_OPTIONS=--experimental-sqlite npm start`.

### Data demo tidak muncul

```bash
npm run seed        # ganti data program
npm run seed:add    # isi jika kosong
```

Semak `GET /api/health` → `records`.

### Lupa port / pelayan tidak bermula

Semak `server.log` di folder projek, atau jalankan `npm start` di terminal hadapan untuk melihat output.

---

## 6. Reset dan sandaran data

Semua keadaan berada dalam dua lokasi:

```text
data/smartpulse.db      (+ -wal, -shm)
exports/*.pdf, *.docx
```

**Sandaran:** hentikan pelayan, kemudian salin folder `data/` (ketiga-tiga fail) dan, jika perlu, `exports/`.

**Reset penuh:**

```bash
# hentikan pelayan dahulu
rm -f data/smartpulse.db data/smartpulse.db-wal data/smartpulse.db-shm
npm run seed
```

Skema dicipta semula secara automatik apabila pelayan bermula (`CREATE TABLE IF NOT EXISTS`), dan migrasi `ALTER TABLE` berjalan pada setiap permulaan.

---

## 7. Senarai semak pemasangan

- [ ] `node -v` ≥ 22.5
- [ ] `npm install` selesai tanpa ralat
- [ ] `npm run seed` melaporkan rekod dimasukkan
- [ ] `npm start` memaparkan `http://127.0.0.1:4173`
- [ ] `GET /api/health` memulangkan `ok: true`
- [ ] `pdf.available: true` (jika PDF diperlukan)
- [ ] `llm.available: true` (jika penjanaan AI diperlukan)
- [ ] Satu dokumen boleh dijana, disunting dan dieksport
- [ ] `npm run smoke` dijalankan; lihat [testing.md](testing.md) untuk status semasa (18/19 lulus pada kod semasa)
