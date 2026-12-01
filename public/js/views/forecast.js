// SmartPulse - Module 2: forecasting view
import { api } from '../api.js';
import { esc, toast, num, rm, pct, dt, dOnly, riskBadge, withLoading } from '../ui.js';

const todayPlus = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

export async function render(root, { state }) {
  const meta = state.meta || await api.get('/api/meta');
  const cats = meta.categories || [];

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Ramalan Program</h1>
        <div class="desc">Unjuran kehadiran dan perbelanjaan berdasarkan ${meta.historyCount} rekod program sejarah, dengan pengiraan yang boleh diaudit — bukan tekaan LLM.</div>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:340px minmax(0,1fr);align-items:start">
      <div class="card card-pad">
        <h3 style="font-size:14px;margin-bottom:12px">Parameter program</h3>
        <div class="field">
          <label class="label" for="f-cat">Kategori program</label>
          <select id="f-cat">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label class="label" for="f-date">Tarikh program</label>
          <input id="f-date" type="date" value="${todayPlus(45)}">
        </div>
        <div class="field">
          <label class="label" for="f-cap">Kapasiti tempat</label>
          <input id="f-cap" type="number" min="0" value="300">
        </div>
        <div class="field">
          <label class="label" for="f-exp">Peserta dijangka mendaftar</label>
          <input id="f-exp" type="number" min="0" value="200">
          <div class="hint">Jumlah pendaftaran yang disasarkan. Kehadiran sebenar diunjur = pendaftaran × kadar kehadiran.</div>
        </div>
        <div class="field">
          <label class="label" for="f-budget">Anggaran bajet (RM)</label>
          <input id="f-budget" type="number" min="0" value="15000">
        </div>
        <button class="btn btn-primary btn-lg" id="btn-run" style="width:100%;margin-top:4px">Ramal Sekarang</button>
        <div class="hint" style="margin-top:9px">Model: kadar kehadiran berwajaran resensi × faktor bulan × faktor hari, diselaraskan dengan kapasiti tempat.</div>
      </div>

      <div id="result">
        <div class="card card-pad">
          <div class="empty">
            <div class="big">↗</div>
            <p>Isi parameter di sebelah kiri untuk melihat unjuran.</p>
            <p class="hint">Model menggunakan kadar kehadiran sebenar program lepas dalam kategori yang sama.</p>
          </div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px" id="overview-card">
      <div class="card-head"><div><h3>Ringkasan data sejarah</h3><div class="sub">Asas model ramalan</div></div></div>
      <div id="overview-body"><div class="card-pad"><div class="skeleton" style="height:120px"></div></div></div>
    </div>
  `;

  const runBtn = root.querySelector('#btn-run');
  const resultEl = root.querySelector('#result');

  const run = async () => {
    const restore = withLoading(runBtn, 'Mengira…');
    try {
      const payload = {
        category: root.querySelector('#f-cat').value,
        date: root.querySelector('#f-date').value,
        venueCapacity: Number(root.querySelector('#f-cap').value) || null,
        expectedParticipants: Number(root.querySelector('#f-exp').value) || null,
        budget: Number(root.querySelector('#f-budget').value) || null,
      };
      const r = await api.post('/api/forecast', payload);
      paint(r);
    } catch (err) {
      toast(err.message, 'err', 7000);
    } finally {
      restore();
    }
  };
  runBtn.addEventListener('click', run);

  const paint = (r) => {
    const p = r.prediction;
    const iv = p.interval;
    const span = Math.max(1, iv.high - iv.low);
    const pos = Math.min(100, Math.max(0, ((p.attendance - iv.low) / span) * 100));
    const exp = r.input.expectedParticipants || 0;

    resultEl.innerHTML = `
      <div class="grid g-2" style="margin-bottom:14px">
        <div class="kpi accent" style="grid-column:span 2">
          <div class="k">Unjuran kehadiran</div>
          <div class="v">${num(p.attendance)} <small>peserta</small></div>
          <div class="d">Selang keyakinan 80%: ${num(iv.low)} – ${num(iv.high)} peserta · kadar kehadiran ${pct(p.attendanceRate)}</div>
          <div class="interval-bar">
            <div class="track"><div class="fill" style="left:0;width:100%;opacity:.35"></div><div class="pin" style="left:${pos}%"></div></div>
            <div class="interval-labels"><span>${num(iv.low)}</span><span>unjuran ${num(p.attendance)}</span><span>${num(iv.high)}</span></div>
          </div>
        </div>
        <div class="kpi">
          <div class="k">Perbelanjaan dijangka</div>
          <div class="v">${p.expenditure ? rm(p.expenditure) : '—'}</div>
          <div class="d">${p.expenditureBasis === 'budget' ? 'Berdasarkan nisbah perbelanjaan sebenar / bajet kategori' : p.expenditureBasis === 'cost_per_head' ? 'Berdasarkan kos per peserta sejarah' : 'Tiada asas kos'}</div>
        </div>
        <div class="kpi">
          <div class="k">Tahap risiko</div>
          <div class="v" style="font-size:24px">${riskBadge(p.riskLevel)}</div>
          <div class="d">Skor risiko ${p.riskScore}/100 · keyakinan model ${esc(p.confidence)}</div>
        </div>
      </div>

      <div class="grid g-2">
        <div class="card">
          <div class="card-head"><div><h3>Faktor penentu</h3><div class="sub">Bagaimana angka ini terbentuk</div></div></div>
          <div class="card-pad" style="padding-top:6px">
            ${r.drivers.map((d) => `
              <div class="driver">
                <div>${esc(d.label)}<div class="effect">${esc(d.effect)}</div></div>
                <div class="val">${typeof d.value === 'number' && d.value <= 2 ? d.value.toFixed(3) : num(d.value)}</div>
              </div>`).join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Cadangan peruntukan sumber</h3><div class="sub">Berdasarkan ${num(p.attendance)} peserta</div></div></div>
          <table class="table">
            <thead><tr><th>Sumber</th><th class="num">Kuantiti</th><th>Unit</th></tr></thead>
            <tbody>${r.resources.map((x) => `<tr><td>${esc(x.item)}</td><td class="num"><strong>${num(x.qty)}</strong></td><td class="hint">${esc(x.unit)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </div>

      <div class="grid g-2" style="margin-top:14px">
        <div class="card">
          <div class="card-head"><div><h3>Risiko &amp; nota</h3><div class="sub">${r.risks.length + r.notes.length} perkara diberi perhatian</div></div></div>
          <div class="card-pad" style="padding-top:6px">
            ${[...r.risks, ...r.notes.map((n) => ({ level: 'info', text: n.text }))].map((x) => `
              <div class="risk ${esc(x.level)}"><div class="dot"></div><div>${esc(x.text)}</div></div>`).join('') || '<div class="empty">Tiada risiko dikesan.</div>'}
          </div>
        </div>

        <div class="card">
          <div class="card-head"><div><h3>Program perbandingan</h3><div class="sub">5 program terakhir dalam kategori sama</div></div></div>
          <table class="table">
            <thead><tr><th>Program</th><th>Tarikh</th><th class="num">Daftar</th><th class="num">Hadir</th><th class="num">Kadar</th></tr></thead>
            <tbody>${r.comparables.length ? r.comparables.map((c) => `<tr>
              <td>${esc(c.name)}</td><td>${dOnly(c.date)}</td>
              <td class="num">${num(c.registered)}</td><td class="num">${num(c.attended)}</td><td class="num">${pct(c.rate)}</td>
            </tr>`).join('') : '<tr><td colspan="5" class="hint">Tiada program setanding.</td></tr>'}</tbody>
          </table>
        </div>
      </div>

      <div class="card card-pad" style="margin-top:14px">
        <div class="row" style="gap:18px;align-items:flex-start">
          <div style="flex:1;min-width:220px">
            <div class="hint"><strong>Model</strong><br>${esc(r.modelInfo.method)}<br>
            Rekod digunakan: ${r.modelInfo.recordsUsed} (kategori: ${r.modelInfo.categoryRecords}) · Kadar asas global ${pct(r.modelInfo.showUpRateGlobal)}${r.modelInfo.costPerAttendee ? ' · Kos/peserta ' + rm(r.modelInfo.costPerAttendee) : ''}</div>
          </div>
          <div style="min-width:200px">
            <div class="hint"><strong>Pengesahan model (leave-one-out)</strong><br>
            MAPE ${r.validation.mape}% · MAE ${r.validation.mae} · RMSE ${r.validation.rmse ?? '—'} · R² ${r.validation.r2 ?? '—'} · ${r.validation.withinInterval}% kehadiran sebenar jatuh dalam selang 80% (${r.validation.n} program)</div>
          </div>
        </div>
        ${p.capacityUtilisation !== null ? `<div class="hint" style="margin-top:8px">Penggunaan kapasiti dijangka: ${pct(p.capacityUtilisation)}${exp ? ` · ${num(exp)} peserta dijangka mendaftar` : ''}</div>` : ''}
      </div>
    `;
  };

  // -------------------------------------------------- overview
  try {
    const o = await api.get('/api/forecast/overview');
    const v = o.validation;
    root.querySelector('#overview-body').innerHTML = `
      <div class="card-pad" style="padding-bottom:0">
        <div class="row" style="gap:26px;margin-bottom:12px">
          <div><div class="hint">Rekod</div><strong style="font-size:20px">${o.totalRecords}</strong></div>
          <div><div class="hint">Tempoh</div><strong>${dOnly(o.dateRange.from)} – ${dOnly(o.dateRange.to)}</strong></div>
          <div><div class="hint">MAPE</div><strong style="font-size:20px">${v.mape}%</strong></div>
          <div><div class="hint">Dalam selang 80%</div><strong style="font-size:20px">${v.withinInterval}%</strong></div>
        </div>
      </div>
      <table class="table">
        <thead><tr><th>Kategori</th><th class="num">Rekod</th><th class="num">Purata hadir</th><th class="num">Kadar kehadiran</th><th class="num">Jumlah perbelanjaan</th><th>Program terakhir</th></tr></thead>
        <tbody>${o.categories.map((c) => `<tr>
          <td><strong>${esc(c.category)}</strong></td>
          <td class="num">${c.records}</td>
          <td class="num">${num(c.avgAttendance)}</td>
          <td class="num">${pct(c.avgRate)}</td>
          <td class="num">${rm(c.totalExpenditure)}</td>
          <td>${dOnly(c.lastProgramme)}</td>
        </tr>`).join('')}</tbody>
      </table>`;
  } catch (err) {
    root.querySelector('#overview-body').innerHTML = `<div class="card-pad hint">Gagal memuatkan ringkasan: ${esc(err.message)}</div>`;
  }

  run();
}
