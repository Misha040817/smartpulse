// SmartPulse - Overview dashboard
import { api } from '../api.js';
import { esc, num, dt, dOnly } from '../ui.js';
import { lineChart, barChart, donutChart } from '../charts.js';

const statusBadge = (s) => {
  const map = {
    draft: ['draft', 'Draf'], submitted: ['accent', 'Dihantar'], approved: ['final', 'Diluluskan'],
    needs_revision: ['risk-sederhana', 'Perlu semakan'], rejected: ['risk-tinggi', 'Ditolak'],
  };
  const [cls, label] = map[s] || ['', s];
  return `<span class="badge ${cls}">${label}</span>`;
};

const kpi = (label, value, detail, icon, accent = false, tone = '') => `
  <div class="card kpi-tile ${accent ? 'accent' : ''} ${tone}">
    <div class="kpi-top"><span>${esc(label)}</span><span class="kpi-ic">${icon}</span></div>
    <div class="v">${value}</div>
    <div class="d">${esc(detail)}</div>
  </div>`;

export async function render(root, { state }) {
  const d = await api.get('/api/dashboard');
  const k = d.kpi;
  const user = state.user;

  root.innerHTML = `
    <section class="dash-hero">
      <div class="hello">
        <div class="eyebrow">Papan Pemuka</div>
        <h1>${user ? `Selamat kembali, ${esc(user.name.split(' ')[0])}.` : 'Gambaran keseluruhan SmartPulse.'}</h1>
        <p>Jana kertas kerja, ramal hasil program dan audit dokumen sebelum dihantar untuk kelulusan.</p>
      </div>
      <div class="hero-actions">
        <a class="btn btn-primary btn-lg" href="#/generate">+ Kertas Kerja Baharu</a>
        <a class="btn btn-lg" href="#/audit">Audit Dokumen</a>
        <a class="btn btn-lg" href="#/forecast">Ramal Program</a>
      </div>
      ${k.upcoming ? `<div class="next-up">
          <div class="k">Program akan datang</div>
          <div class="v">${esc(k.upcoming.name)}</div>
          <div class="d">${dOnly(k.upcoming.date)} · ${esc(k.upcoming.category)}</div>
        </div>` : ''}
    </section>

    <div class="kpi-grid">
      ${kpi('Jumlah program', num(k.programmes), k.upcoming ? '1 program akan datang' : 'Rekod sejarah', '▦')}
      ${kpi('Kertas kerja dijana', num(k.paperwork), `${k.drafts} draf · ${k.submitted} dihantar`, '▤')}
      ${kpi('Dokumen diaudit', num(k.audited), k.avgAuditScore !== null ? `purata skor ${k.avgAuditScore}/100` : 'Belum ada audit', '✓')}
      ${kpi('Kehadiran dijangka', k.predictedAttendance !== null ? num(k.predictedAttendance) : '—', 'Ramalan program terkini', '↗', true)}
      ${kpi('Purata skor audit', k.avgAuditScore !== null ? `${k.avgAuditScore}<small>/100</small>` : '—', k.audited ? `${k.audited} laporan` : 'Tiada laporan', '◎')}
      ${kpi('Perlu semakan', num(k.needsRevision), 'Dokumen dibuang semasa audit', '!', false, k.needsRevision ? 'warn' : '')}
      ${kpi('Program diluluskan', num(k.approved), `${k.paperwork ? Math.round((k.approved / k.paperwork) * 100) : 0}% daripada dokumen`, '★', false, 'ok')}
      ${kpi('Garis panduan', num(k.guidelines), k.guidelines ? 'Rujukan pematuhan aktif' : 'Belum dimuat naik', '≡')}
    </div>

    <div class="dash-grid">
      <div class="card chart-card span-2">
        <div class="card-head">
          <div><h3>Kehadiran lapan bulan</h3><div class="sub">Pendaftaran vs kehadiran sebenar</div></div>
          <div class="right">
            <span class="legend"><i style="background:#0f766e"></i>Hadir</span>
            <span class="legend"><i style="background:#2563eb"></i>Daftar</span>
          </div>
        </div>
        <div class="card-pad"><div id="chart-trend"></div></div>
      </div>

      <div class="card chart-card">
        <div class="card-head"><div><h3>Status audit</h3><div class="sub">${k.audited} dokumen diaudit</div></div></div>
        <div class="card-pad"><div id="chart-audit"></div></div>
      </div>

      <div class="card chart-card">
        <div class="card-head"><div><h3>Kategori program</h3><div class="sub">Taburan rekod sejarah</div></div></div>
        <div class="card-pad"><div id="chart-cat"></div></div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h3>Aktiviti terkini</h3><div class="sub">Dokumen, audit dan data program</div></div>
          <div class="right"><a class="btn btn-sm btn-ghost" href="#/documents">Semua</a></div>
        </div>
        <ul class="activity">
          ${d.activity.map((a) => `
            <li>
              <span class="act-ic ${esc(a.kind)}">${esc(a.icon)}</span>
              <div class="act-body"><div class="act-title">${esc(a.title)}</div><div class="act-detail">${esc(a.detail)}</div></div>
              <div class="act-time">${dt(a.at)}</div>
            </li>`).join('') || '<li class="empty">Tiada aktiviti.</li>'}
        </ul>
      </div>
    </div>

    <div class="dash-grid two">
      <div class="card">
        <div class="card-head">
          <div><h3>Dokumen terkini</h3><div class="sub">${k.paperwork} kertas kerja dalam sistem</div></div>
          <div class="right"><a class="btn btn-sm" href="#/generate">Jana baharu</a></div>
        </div>
        ${d.recentDocuments.length ? `<table class="table">
          <thead><tr><th>Program</th><th>Status</th><th>Kelengkapan</th><th>Dikemas kini</th></tr></thead>
          <tbody>${d.recentDocuments.map((doc) => `<tr style="cursor:pointer" onclick="location.hash='#/documents/${doc.id}'">
            <td><strong>${esc(doc.title)}</strong><div class="hint">${esc(doc.category || 'Tanpa kategori')}</div></td>
            <td>${statusBadge(doc.status)}</td>
            <td>${doc.missingCount ? `<span class="badge risk-sederhana">${doc.missingCount} tiada</span>` : '<span class="badge accent">Lengkap</span>'}</td>
            <td>${dt(doc.updatedAt)}</td>
          </tr>`).join('')}</tbody>
        </table>` : `<div class="empty"><div class="big">▤</div><p>Belum ada kertas kerja.</p><a class="btn btn-primary" href="#/generate">Jana kertas kerja pertama</a></div>`}
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Pengesahan model ramalan</h3><div class="sub">Backtest leave-one-out</div></div></div>
        <div class="card-pad">
          ${d.validation ? `
            <div class="metrics">
              <div><span>MAPE</span><strong>${d.validation.mape}%</strong></div>
              <div><span>MAE</span><strong>${d.validation.mae}</strong></div>
              <div><span>RMSE</span><strong>${d.validation.rmse ?? '—'}</strong></div>
              <div><span>R²</span><strong>${d.validation.r2 ?? '—'}</strong></div>
            </div>
            <div class="hint" style="margin:10px 0 14px">Setiap rekod diunjur tanpa menggunakan rekod itu sendiri, kemudian dibandingkan dengan kehadiran sebenar.</div>
            <a class="btn btn-sm" href="#/forecast">Lihat ramalan penuh</a>
          ` : '<div class="empty">Data sejarah belum mencukupi untuk pengesahan model.</div>'}
          <div class="mini-list">
            ${(d.categoryMix || []).slice(0, 4).map((c) => `
              <div class="mini-row"><span>${esc(c.label)}</span><span class="mono">${c.value} rekod</span></div>`).join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  lineChart(root.querySelector('#chart-trend'), {
    labels: d.trend.map((t) => t.label),
    series: [
      { name: 'Hadir', color: '#0f766e', points: d.trend.map((t) => t.attended) },
      { name: 'Daftar', color: '#2563eb', points: d.trend.map((t) => t.registered) },
    ],
    height: 240,
    format: (v) => num(v),
  });

  const auditTotal = d.auditMix.reduce((s, x) => s + x.value, 0);
  if (auditTotal > 0) {
    donutChart(root.querySelector('#chart-audit'), {
      slices: d.auditMix,
      height: 240,
      centerValue: String(auditTotal),
      centerLabel: 'audit',
      format: (v) => num(v),
    });
  } else {
    root.querySelector('#chart-audit').innerHTML = `<div class="empty" style="height:240px;display:grid;place-items:center">
      <div><div class="big">✓</div><p>Belum ada audit dijalankan.</p><a class="btn btn-sm btn-primary" href="#/audit">Audit dokumen</a></div></div>`;
  }

  barChart(root.querySelector('#chart-cat'), {
    bars: d.categoryMix.map((c) => ({ label: c.label.split(' / ')[0], value: c.value })),
    height: 240,
    format: (v) => num(v),
  });
}
