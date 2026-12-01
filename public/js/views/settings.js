// SmartPulse - Settings
import { api } from '../api.js';
import { esc, num, toast } from '../ui.js';

export async function render(root, { state }) {
  const s = await api.get('/api/settings');
  const theme = document.documentElement.dataset.theme || 'light';

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Settings</h1>
        <div class="desc">Konfigurasi sistem, model AI, template dan data. Kunci API tidak dipaparkan di sini.</div>
      </div>
    </div>

    <div class="grid g-2">
      <div class="card">
        <div class="card-head"><div><h3>Model AI</h3><div class="sub">Penyedia LLM untuk penjanaan dan audit</div></div></div>
        <div class="card-pad">
          <div class="setting-row">
            <div class="body"><strong>Status</strong><span>${s.llm.available ? 'Bersambung' : 'Tiada kunci API — mod templat'}</span></div>
            <span class="chip ${s.llm.available ? 'ok' : 'warn'}">${s.llm.available ? 'Aktif' : 'Tidak aktif'}</span>
          </div>
          <div class="setting-row">
            <div class="body"><strong>Model</strong><span>${esc(s.llm.model)}</span></div>
            <span class="mono hint">${esc(s.llm.baseUrl)}</span>
          </div>
          <div class="setting-row">
            <div class="body"><strong>Eksport PDF</strong><span>Chrome/Edge headless</span></div>
            <span class="chip ${s.pdf.available ? 'ok' : 'warn'}">${s.pdf.available ? 'Sedia' : 'Tidak ditemui'}</span>
          </div>
          <div class="hint" style="margin-top:10px">Tetapkan <span class="mono">SMARTPULSE_LLM_API_KEY</span> dalam fail <span class="mono">.env</span> untuk menukar penyedia model. Kunci dibaca daripada pemboleh ubah persekitaran dan tidak pernah dihantar ke pelayar.</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Paparan</h3><div class="sub">Tema dan kebolehcapaian</div></div></div>
        <div class="card-pad">
          <div class="setting-row">
            <div class="body"><strong>Tema antara muka</strong><span>Mod terang atau gelap</span></div>
            <button class="btn btn-sm" id="theme-toggle">${theme === 'dark' ? 'Tukar ke terang' : 'Tukar ke gelap'}</button>
          </div>
          <div class="setting-row">
            <div class="body"><strong>Bahasa dokumen lalai</strong><span>Bahasa Melayu (boleh ditukar semasa menjana)</span></div>
            <span class="chip">BM</span>
          </div>
          <div class="setting-row">
            <div class="body"><strong>Zon masa</strong><span>${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}</span></div>
            <span class="chip ok">Aktif</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Template institusi</h3><div class="sub">${s.templates.length} template tersedia</div></div></div>
        <div class="card-pad">
          ${s.templates.map((t) => `
            <div class="setting-row">
              <div class="body"><strong>${esc(t.name)}</strong><span>${esc(t.note)}</span></div>
              <span class="badge accent">${esc(t.id)}</span>
            </div>`).join('')}
          <div class="hint" style="margin-top:10px">Template menentukan kepala surat, nombor rujukan dan blok tandatangan. Pengurusan template tersuai untuk pentadbir akan ditambah bersama modul peranan.</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Data</h3><div class="sub">Storan tempatan SQLite</div></div></div>
        <div class="card-pad">
          <div class="stat-strip" style="grid-template-columns:1fr 1fr;margin-bottom:12px">
            <div><div class="hint">Program</div><strong style="font-size:20px">${num(s.counts.programmes)}</strong></div>
            <div><div class="hint">Dokumen</div><strong style="font-size:20px">${num(s.counts.documents)}</strong></div>
            <div><div class="hint">Audit</div><strong style="font-size:20px">${num(s.counts.audits)}</strong></div>
            <div><div class="hint">Garis panduan</div><strong style="font-size:20px">${num(s.counts.guidelines)}</strong></div>
          </div>
          <div class="setting-row">
            <div class="body"><strong>Eksport dataset</strong><span>CSV semua rekod program</span></div>
            <a class="btn btn-sm" href="/api/export/dataset.csv">Muat turun</a>
          </div>
          <div class="setting-row">
            <div class="body"><strong>Data sintetik</strong><span>Rekod demo dijana secara deterministik untuk pengujian</span></div>
            <span class="badge risk-sederhana">Demo</span>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Peranan pengguna</h3><div class="sub">Matriks akses yang akan dikuatkuasakan</div></div></div>
        <div class="card-pad">
          <table class="table">
            <thead><tr><th>Tindakan</th><th>Pelajar</th><th>Pensyarah</th><th>Pentadbir</th></tr></thead>
            <tbody>
              <tr><td>Jana kertas kerja</td><td>✓</td><td>✓</td><td>✓</td></tr>
              <tr><td>Hantar untuk kelulusan</td><td>✓</td><td>—</td><td>✓</td></tr>
              <tr><td>Semak &amp; komen</td><td>—</td><td>✓</td><td>✓</td></tr>
              <tr><td>Lulus / tolak</td><td>—</td><td>—</td><td>✓</td></tr>
              <tr><td>Urus garis panduan</td><td>—</td><td>—</td><td>✓</td></tr>
            </tbody>
          </table>
          <div class="hint" style="margin-top:8px">Pengesahan log masuk dan kawalan akses berasaskan peranan sedang disiapkan; sesi ini berjalan dalam mod demo tanpa log masuk.</div>
        </div>
      </div>
    </div>
  `;

  root.querySelector('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('smartpulse.theme', next); } catch { /* ignore */ }
    root.querySelector('#theme-toggle').textContent = next === 'dark' ? 'Tukar ke terang' : 'Tukar ke gelap';
    toast('Tema dikemas kini.');
  });
}
