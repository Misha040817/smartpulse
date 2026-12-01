// SmartPulse - self-contained dashboard HTML export (snapshot, opens without the server)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('en-MY'));
const pct = (v) => (v === null || v === undefined ? '—' : (Number(v) * 100).toFixed(0) + '%');
const rm = (v) => (v === null || v === undefined ? '—' : 'RM ' + Number(v).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const PALETTE = ['#0f766e', '#2563eb', '#7c3aed', '#b45309', '#0891b2', '#be123c'];

function lineSvg(trend, { height = 230 } = {}) {
  const W = 720, pad = { l: 44, r: 14, t: 14, b: 26 };
  const series = [
    { name: 'Hadir', color: '#0f766e', values: trend.map((t) => t.attended) },
    { name: 'Daftar', color: '#2563eb', values: trend.map((t) => t.registered) },
  ];
  const max = Math.max(10, ...series.flatMap((s) => s.values)) * 1.08;
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, trend.length - 1);
  const y = (v) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const gy = pad.t + f * (height - pad.t - pad.b);
    return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" stroke="#e2e8e5" stroke-dasharray="3 4"/>` +
      `<text x="${pad.l - 8}" y="${gy + 4}" text-anchor="end" font-size="10" fill="#6b7d75">${Math.round(max * (1 - f))}</text>`;
  }).join('');
  const paths = series.map((s) => {
    const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const dots = s.values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="#fff" stroke="${s.color}" stroke-width="2"><title>${esc(s.name)} ${esc(trend[i].label)}: ${num(v)}</title></circle>`).join('');
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.4"/><path d="${d} L${x(trend.length - 1)},${height - pad.b} L${x(0)},${height - pad.b} Z" fill="${s.color}" opacity=".08"/>${dots}`;
  }).join('');
  const labels = trend.map((t, i) => `<text x="${x(i)}" y="${height - 8}" text-anchor="middle" font-size="10" fill="#6b7d75">${esc(t.label)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${height}" style="width:100%;height:${height}px">${grid}${paths}${labels}</svg>`;
}

function donutSvg(mix, { height = 200 } = {}) {
  const count = mix.reduce((s, x) => s + x.value, 0);
  const total = count || 1;
  const cx = 92, cy = height / 2, R = 62, r = 40;
  let a0 = -Math.PI / 2;
  const arcs = mix.map((s, i) => {
    const frac = s.value / total;
    const a1 = a0 + frac * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad, ang) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1), [x2, y2] = p(r, a1), [x3, y3] = p(r, a0);
    const color = s.color || PALETTE[i % PALETTE.length];
    const d = frac >= 0.999
      ? `M${cx - R},${cy} a${R},${R} 0 1,0 ${R * 2},0 a${R},${R} 0 1,0 ${-R * 2},0 M${cx - r},${cy} a${r},${r} 0 1,1 ${r * 2},0 a${r},${r} 0 1,1 ${-r * 2},0`
      : `M${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 ${large} 1 ${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} A${r},${r} 0 ${large} 0 ${x3.toFixed(1)},${y3.toFixed(1)} Z`;
    a0 = a1;
    return `<path d="${d}" fill="${color}" fill-rule="evenodd"><title>${esc(s.label)}: ${s.value}</title></path>`;
  }).join('');
  const legend = mix.map((s, i) => `
    <g transform="translate(190, ${28 + i * 24})">
      <rect width="9" height="9" rx="2" y="3" fill="${s.color || PALETTE[i % PALETTE.length]}"/>
      <text x="16" y="11" font-size="11.5" fill="#374a43">${esc(s.label)}</text>
      <text x="420" y="11" font-size="11.5" text-anchor="end" fill="#6b7d75">${num(s.value)}</text>
    </g>`).join('');
  return `<svg viewBox="0 0 720 ${height}" style="width:100%;height:${height}px">${arcs}
    <text x="${cx}" y="${cy + 2}" text-anchor="middle" font-size="24" font-weight="700" fill="#10201b">${num(count)}</text>
    <text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="10" fill="#6b7d75">audit</text>${legend}</svg>`;
}

function barSvg(items, { height = 200 } = {}) {
  const W = 720, pad = { l: 30, r: 10, t: 20, b: 30 };
  const max = Math.max(...items.map((i) => i.value), 1) * 1.15;
  const slot = (W - pad.l - pad.r) / Math.max(1, items.length);
  const bw = Math.min(52, slot * 0.6);
  const bars = items.map((it, i) => {
    const h = ((height - pad.t - pad.b) * it.value) / max;
    const bx = pad.l + i * slot + (slot - bw) / 2;
    return `<rect x="${bx}" y="${height - pad.b - h}" width="${bw}" height="${Math.max(2, h)}" rx="4" fill="${PALETTE[i % PALETTE.length]}"><title>${esc(it.label)}: ${it.value}</title></rect>` +
      `<text x="${bx + bw / 2}" y="${Math.min(height - pad.b - h - 6, height - pad.b - 6)}" text-anchor="middle" font-size="10" fill="#6b7d75">${it.value}</text>` +
      `<text x="${bx + bw / 2}" y="${height - 10}" text-anchor="middle" font-size="9.5" fill="#6b7d75">${esc(it.label.split(' / ')[0])}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${height}" style="width:100%;height:${height}px"><line x1="${pad.l}" x2="${W - pad.r}" y1="${height - pad.b}" y2="${height - pad.b}" stroke="#cfd9d4"/>${bars}</svg>`;
}

export function renderDashboardHtml(data, { generatedAt = new Date() } = {}) {
  const k = data.kpi;
  const stamp = generatedAt.toLocaleString('ms-MY', { dateStyle: 'long', timeStyle: 'short', hourCycle: 'h23' });
  const kpi = (label, value, detail, accent = false) => `
    <div class="kpi ${accent ? 'accent' : ''}">
      <div class="k">${esc(label)}</div>
      <div class="v">${value}</div>
      <div class="d">${esc(detail)}</div>
    </div>`;

  const statusBadge = (s) => {
    const map = { draft: ['Draf', '#b45309'], submitted: ['Dihantar', '#0f766e'], approved: ['Diluluskan', '#15803d'], needs_revision: ['Perlu semakan', '#b45309'], rejected: ['Ditolak', '#b42318'] };
    const [label, color] = map[s] || [s, '#6b7d75'];
    return `<span class="badge" style="color:${color};border-color:${color}40;background:${color}12">${esc(label)}</span>`;
  };

  return `<!doctype html>
<html lang="ms"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SmartPulse — Papan Pemuka (${esc(stamp)})</title>
<style>
  :root{--bg:#f4f6f5;--surface:#fff;--ink:#10201b;--ink2:#374a43;--muted:#6b7d75;--line:#e2e8e5;--accent:#0f766e;--accent2:#0b5a54;--soft:#e3f2ee}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font-family:"Segoe UI",system-ui,-apple-system,Arial,sans-serif;font-size:14.5px;line-height:1.55}
  .wrap{max-width:1180px;margin:0 auto;padding:24px}
  header.hero{background:radial-gradient(800px 320px at 92% -30%,rgba(45,212,191,.25),transparent 60%),linear-gradient(120deg,#0a1f19,#0f3b31 55%,#12695c);color:#eaf6f1;border-radius:18px;padding:26px 28px;margin-bottom:18px}
  .hero h1{margin:0 0 6px;font-size:24px;letter-spacing:-.02em;color:#fff}
  .hero p{margin:0;color:#b7d8cd;font-size:13.5px}
  .hero .stamp{margin-top:12px;font-size:11.5px;color:#8fd8c7;letter-spacing:.04em;text-transform:uppercase}
  .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
  .kpi{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:15px 16px}
  .kpi .k{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;font-weight:600}
  .kpi .v{font-size:25px;font-weight:700;letter-spacing:-.03em;margin-top:7px}
  .kpi .d{font-size:12px;color:var(--muted);margin-top:2px}
  .kpi.accent{background:linear-gradient(140deg,#0f766e,#0b5a54);border-color:transparent;color:#fff}
  .kpi.accent .k,.kpi.accent .d{color:#bfe3d8}
  .grid{display:grid;grid-template-columns:1.5fr 1fr;gap:14px;margin-bottom:14px}
  .card{background:var(--surface);border:1px solid var(--line);border-radius:14px;overflow:hidden}
  .card h3{margin:0;padding:14px 18px 0;font-size:14px}
  .card .sub{padding:2px 18px 10px;font-size:12px;color:var(--muted)}
  .card .body{padding:6px 14px 14px}
  table{width:100%;border-collapse:collapse;font-size:12.8px}
  th{text-align:left;font-size:10.8px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);padding:8px 12px;background:#f8faf9;border-bottom:1px solid var(--line)}
  td{padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top}
  tr:last-child td{border-bottom:0}
  .num{text-align:right;font-variant-numeric:tabular-nums}
  .badge{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:5px;border:1px solid var(--line);white-space:nowrap}
  .muted{color:var(--muted)}
  .list{list-style:none;margin:0;padding:0}
  .list li{display:flex;gap:10px;padding:9px 18px;border-bottom:1px solid var(--line);font-size:13px}
  .list li:last-child{border-bottom:0}
  .list .t{font-size:11px;color:var(--muted);margin-left:auto;white-space:nowrap}
  .metric{display:flex;gap:22px;flex-wrap:wrap;margin-bottom:6px}
  .metric span{display:block;font-size:10.8px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
  .metric strong{font-size:20px;letter-spacing:-.02em}
  footer{margin-top:18px;font-size:11.6px;color:var(--muted);border-top:1px solid var(--line);padding-top:12px}
  @media(max-width:900px){.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.grid{grid-template-columns:1fr}}
  @media print{body{background:#fff}.hero{box-shadow:none}.card,.kpi{break-inside:avoid}}
</style></head>
<body><div class="wrap">
  <header class="hero">
    <h1>SmartPulse — Papan Pemuka</h1>
    <p>Generate. Predict. Audit. · Ringkasan program, kertas kerja dan audit.</p>
    <div class="stamp">Snapshot dijana ${esc(stamp)} · baca sahaja</div>
  </header>

  <div class="kpis">
    ${kpi('Jumlah program', num(k.programmes), k.upcoming ? '1 akan datang' : 'Rekod sejarah')}
    ${kpi('Kertas kerja dijana', num(k.paperwork), `${k.drafts} draf · ${k.submitted} dihantar`)}
    ${kpi('Dokumen diaudit', num(k.audited), k.avgAuditScore !== null ? `purata ${k.avgAuditScore}/100` : 'Belum ada audit')}
    ${kpi('Kehadiran dijangka', k.predictedAttendance !== null ? num(k.predictedAttendance) : '—', 'Ramalan terkini', true)}
    ${kpi('Purata skor audit', k.avgAuditScore !== null ? k.avgAuditScore + '/100' : '—', k.audited ? `${k.audited} laporan` : 'Tiada')}
    ${kpi('Perlu semakan', num(k.needsRevision), 'Selepas audit')}
    ${kpi('Dokumen diluluskan', num(k.approved), k.paperwork ? Math.round((k.approved / k.paperwork) * 100) + '% daripada dokumen' : '—')}
    ${kpi('Garis panduan', num(k.guidelines), k.guidelines ? 'Aktif' : 'Belum dimuat naik')}
  </div>

  <div class="grid">
    <div class="card">
      <h3>Kehadiran lapan bulan</h3><div class="sub">Pendaftaran vs kehadiran sebenar</div>
      <div class="body">${lineSvg(data.trend)}</div>
    </div>
    <div class="card">
      <h3>Status audit</h3><div class="sub">${k.audited} dokumen diaudit</div>
      <div class="body">${donutSvg(data.auditMix)}</div>
    </div>
  </div>

  <div class="grid" style="grid-template-columns:1fr 1fr">
    <div class="card">
      <h3>Kategori program</h3><div class="sub">Taburan rekod sejarah</div>
      <div class="body">${barSvg(data.categoryMix)}</div>
    </div>
    <div class="card">
      <h3>Aktiviti terkini</h3><div class="sub">Dokumen, audit dan data program</div>
      <ul class="list">
        ${data.activity.map((a) => `<li><span>${esc(a.icon)}</span><div><div>${esc(a.title)}</div><div class="muted" style="font-size:11.5px">${esc(a.detail)}</div></div><span class="t">${esc(String(a.at).slice(0, 10))}</span></li>`).join('') || '<li class="muted">Tiada aktiviti.</li>'}
      </ul>
    </div>
  </div>

  <div class="card" style="margin-bottom:14px">
    <h3>Dokumen terkini</h3><div class="sub">${k.paperwork} kertas kerja dalam sistem</div>
    <table>
      <thead><tr><th>Program</th><th>Status</th><th class="num">Medan tiada</th><th>Dikemas kini</th></tr></thead>
      <tbody>${data.recentDocuments.map((d) => `<tr>
        <td><strong>${esc(d.title)}</strong><div class="muted" style="font-size:11.5px">${esc(d.category || 'Tanpa kategori')}</div></td>
        <td>${statusBadge(d.status)}</td>
        <td class="num">${d.missingCount || 0}</td>
        <td>${esc(String(d.updatedAt).slice(0, 10))}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="muted">Belum ada dokumen.</td></tr>'}</tbody>
    </table>
  </div>

  <div class="card">
    <h3>Pengesahan model ramalan</h3><div class="sub">Backtest leave-one-out</div>
    <div class="body">
      ${data.validation ? `<div class="metric">
        <div><span>MAPE</span><strong>${data.validation.mape}%</strong></div>
        <div><span>MAE</span><strong>${data.validation.mae}</strong></div>
        <div><span>RMSE</span><strong>${data.validation.rmse ?? '—'}</strong></div>
        <div><span>R²</span><strong>${data.validation.r2 ?? '—'}</strong></div>
        <div><span>Dalam selang 80%</span><strong>${data.validation.withinInterval}%</strong></div>
      </div><div class="muted" style="font-size:11.5px">Data sejarah adalah sintetik untuk demo; unjuran bukan ramalan dunia sebenar yang disahkan.</div>`
      : '<div class="muted">Data sejarah belum mencukupi.</div>'}
    </div>
  </div>

  <footer>
    Dijana oleh SmartPulse · snapshot baca sahaja, bukan aplikasi hidup. Untuk versi interaktif, jalankan
    <code>npm start</code> pada mesin hos. Audit AI bersifat nasihat; kelulusan akhir oleh pentadbir manusia.
  </footer>
</div></body></html>`;
}
