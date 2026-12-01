// SmartPulse - Reports (audit reports, forecasts, dataset)
import { api } from '../api.js';
import { esc, num, rm, dt, dOnly, pct, toast } from '../ui.js';

const scoreColor = (score) => (score === null || score === undefined ? '#64748b' : score >= 90 ? '#15803d' : score >= 70 ? '#b45309' : '#b42318');

export async function render(root) {
  const [auditsRes, forecastRes] = await Promise.all([
    api.get('/api/audits').catch(() => ({ audits: [] })),
    api.get('/api/forecasts').catch(() => ({ forecasts: [] })),
  ]);
  const audits = auditsRes.audits || [];
  const forecasts = forecastRes.forecasts || [];
  const avg = audits.length ? Math.round(audits.reduce((s, a) => s + a.score, 0) / audits.length) : null;
  const passed = audits.filter((a) => a.status === 'PASS').length;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Reports</h1>
        <div class="desc">Laporan audit kertas kerja, rekod ramalan dan set data untuk analisis lanjut.</div>
      </div>
      <div class="right">
        <a class="btn" href="/api/export/dashboard.html">Papan pemuka HTML</a>
        <a class="btn" href="/api/export/dataset.csv">Dataset CSV</a>
        <a class="btn btn-primary" href="#/audit">Audit baharu</a>
      </div>
    </div>

    <div class="stat-strip">
      <div class="card kpi-tile"><div class="kpi-top"><span>Laporan audit</span><span class="kpi-ic">✓</span></div><div class="v">${num(audits.length)}</div><div class="d">${passed} lulus</div></div>
      <div class="card kpi-tile"><div class="kpi-top"><span>Purata skor</span><span class="kpi-ic">◎</span></div><div class="v">${avg !== null ? avg : '—'}</div><div class="d">Rubrik 0–100</div></div>
      <div class="card kpi-tile"><div class="kpi-top"><span>Ramalan disimpan</span><span class="kpi-ic">↗</span></div><div class="v">${num(forecasts.length)}</div><div class="d">Sejarah unjuran</div></div>
      <div class="card kpi-tile"><div class="kpi-top"><span>Perlu semakan</span><span class="kpi-ic">!</span></div><div class="v">${num(audits.filter((a) => a.status !== 'PASS').length)}</div><div class="d">Daripada semua audit</div></div>
    </div>

    <div class="grid g-2">
      <div class="card">
        <div class="card-head"><div><h3>Laporan audit</h3><div class="sub">Skor, status dan risiko</div></div></div>
        ${audits.length ? audits.map((a) => `
          <div class="report-item">
            <div class="score-ring" style="background:${scoreColor(a.score)}18;color:${scoreColor(a.score)};border:2px solid ${scoreColor(a.score)}40">${a.score ?? '—'}</div>
            <div style="flex:1;min-width:0">
              <div style="font-weight:600;font-size:13.4px">${esc(a.source_name || a.document_title || 'Dokumen')}</div>
              <div class="hint">${dt(a.createdAt)} · ${esc(a.status)} · risiko ${esc(a.riskLevel || '—')}</div>
            </div>
            <a class="btn btn-sm" href="#/audit?report=${a.id}">Lihat</a>
          </div>`).join('') : `
          <div class="empty"><div class="big">✓</div><p>Belum ada laporan audit.</p><a class="btn btn-primary" href="#/audit">Audit dokumen pertama</a></div>`}
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Sejarah ramalan</h3><div class="sub">${forecasts.length} unjuran disimpan</div></div></div>
        ${forecasts.length ? `<table class="table">
          <thead><tr><th>Kategori</th><th>Program</th><th class="num">Kehadiran</th><th class="num">Kadar</th><th class="num">Belanja</th></tr></thead>
          <tbody>${forecasts.slice(0, 12).map((f) => `<tr>
            <td>${esc(f.category)}</td>
            <td>${dOnly(f.date)}</td>
            <td class="num">${f.prediction ? num(f.prediction.attendance) : '—'}</td>
            <td class="num">${f.prediction ? pct(f.prediction.attendanceRate) : '—'}</td>
            <td class="num">${f.prediction && f.prediction.expenditure ? rm(f.prediction.expenditure) : '—'}</td>
          </tr>`).join('')}</tbody>
        </table>` : `<div class="empty"><div class="big">↗</div><p>Belum ada ramalan disimpan.</p><a class="btn btn-sm btn-primary" href="#/forecast">Jalankan ramalan</a></div>`}
      </div>
    </div>

    <div class="card card-pad" style="margin-top:14px">
      <div class="row" style="align-items:flex-start;gap:18px">
        <div style="flex:1;min-width:240px">
          <h3 style="font-size:13.6px;margin-bottom:4px">Dataset sintetik</h3>
          <div class="hint">Data sejarah dalam sistem ini adalah data sintetik yang dijana untuk tujuan demonstrasi dan pengujian prototaip. Ia bukan data program sebenar dan unjuran yang berasaskannya tidak boleh dianggap sebagai ramalan dunia sebenar yang telah disahkan.</div>
        </div>
        <a class="btn" href="/api/export/dataset.csv">Muat turun CSV</a>
      </div>
    </div>
  `;
}
