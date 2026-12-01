// SmartPulse - Programme Management
import { api } from '../api.js';
import { esc, num, rm, pct, dOnly, toast, openModal, closeModal, withLoading, confirmDialog } from '../ui.js';

export async function render(root, { state }) {
  const meta = state.meta || await api.get('/api/meta');
  const cats = meta.categories || [];
  const { programmes } = await api.get('/api/programmes');
  let cat = '';
  let q = '';

  const rowsNow = () => programmes
    .filter((p) => !cat || p.category === cat)
    .filter((p) => !q || (p.name + (p.organiser || '') + (p.venue || '')).toLowerCase().includes(q.toLowerCase()));

  const stats = () => {
    const done = programmes.filter((p) => p.status === 'completed');
    const up = programmes.filter((p) => new Date(p.start_at) > new Date());
    const rate = done.length ? done.reduce((s, p) => s + (p.registered ? p.attended / p.registered : 0), 0) / done.length : 0;
    const spend = done.reduce((s, p) => s + Number(p.expenditure || 0), 0);
    return { done: done.length, up: up.length, rate, spend };
  };

  const s = stats();

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Programme Management</h1>
        <div class="desc">Urus rekod program: sejarah kehadiran dan perbelanjaan yang menjadi asas ramalan dan audit.</div>
      </div>
      <div class="right">
        <a class="btn" href="/api/export/dataset.csv">Muat turun dataset</a>
        <button class="btn btn-primary" id="btn-new">+ Program Baharu</button>
      </div>
    </div>

    <div class="stat-strip">
      <div class="card kpi-tile"><div class="kpi-top"><span>Jumlah program</span><span class="kpi-ic">▦</span></div><div class="v">${num(programmes.length)}</div><div class="d">${s.done} selesai · ${s.up} akan datang</div></div>
      <div class="card kpi-tile"><div class="kpi-top"><span>Kadar kehadiran purata</span><span class="kpi-ic">◎</span></div><div class="v">${pct(s.rate)}</div><div class="d">Kehadiran ÷ pendaftaran</div></div>
      <div class="card kpi-tile"><div class="kpi-top"><span>Jumlah perbelanjaan</span><span class="kpi-ic">≡</span></div><div class="v" style="font-size:21px">${rm(s.spend)}</div><div class="d">Rekod selesai</div></div>
      <div class="card kpi-tile"><div class="kpi-top"><span>Kategori aktif</span><span class="kpi-ic">◆</span></div><div class="v">${new Set(programmes.map((p) => p.category)).size}</div><div class="d">Daripada ${cats.length} kategori</div></div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="toolbar">
          <select id="f-cat" style="width:200px"><option value="">Semua kategori</option>${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
          <input type="search" id="f-q" placeholder="Cari program…" style="width:260px">
        </div>
        <div class="right"><span class="hint" id="count"></span></div>
      </div>
      <div style="overflow:auto">
        <table class="table">
          <thead><tr><th>Program</th><th>Kategori</th><th>Tarikh</th><th class="num">Daftar</th><th class="num">Hadir</th><th class="num">Kadar</th><th class="num">Bajet</th><th class="num">Sebenar</th><th></th></tr></thead>
          <tbody id="rows"></tbody>
        </table>
      </div>
    </div>
  `;

  const paint = () => {
    const rows = rowsNow();
    root.querySelector('#count').textContent = `${rows.length} / ${programmes.length} rekod`;
    root.querySelector('#rows').innerHTML = rows.length ? rows.map((p) => {
      const rate = p.registered ? p.attended / p.registered : 0;
      return `<tr>
        <td><strong>${esc(p.name)}</strong><div class="hint">${esc(p.organiser || '')}</div></td>
        <td>${esc(p.category)}</td>
        <td>${dOnly(p.start_at)}</td>
        <td class="num">${num(p.registered)}</td>
        <td class="num">${num(p.attended)}</td>
        <td class="num">${pct(rate)}</td>
        <td class="num">${rm(p.budget)}</td>
        <td class="num">${rm(p.expenditure)}</td>
        <td style="text-align:right;white-space:nowrap">
          <button class="btn btn-sm" data-forecast="${p.id}">Ramal</button>
          <button class="btn btn-sm btn-danger" data-del="${p.id}">Padam</button>
        </td>
      </tr>`;
    }).join('') : `<tr><td colspan="9"><div class="empty">Tiada rekod sepadan.</div></td></tr>`;
  };
  paint();

  root.querySelector('#f-cat').addEventListener('change', (e) => { cat = e.target.value; paint(); });
  root.querySelector('#f-q').addEventListener('input', (e) => { q = e.target.value; paint(); });

  root.querySelector('#rows').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const p = programmes.find((x) => x.id === del.dataset.del);
      if (!(await confirmDialog(`Padam rekod "${p?.name}"? Model ramalan akan dikemas kini.`, { confirmText: 'Padam rekod' }))) return;
      await api.del('/api/programmes/' + del.dataset.del);
      toast('Rekod dipadam.');
      render(root, { state });
      return;
    }
    const fc = e.target.closest('[data-forecast]');
    if (fc) {
      const p = programmes.find((x) => x.id === fc.dataset.forecast);
      sessionStorage.setItem('smartpulse.prefillForecast', JSON.stringify({
        category: p.category, venueCapacity: p.venue_capacity, budget: p.budget, expectedParticipants: p.registered,
      }));
      location.hash = '#/forecast';
    }
  });

  root.querySelector('#btn-new').addEventListener('click', () => {
    const today = new Date().toISOString().slice(0, 10);
    openModal({
      title: 'Tambah program',
      body: `
        <div class="field"><label class="label">Nama program <span class="req">*</span></label><input id="m-name" type="text"></div>
        <div class="field-row">
          <div class="field"><label class="label">Kategori <span class="req">*</span></label><select id="m-cat">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
          <div class="field"><label class="label">Tarikh <span class="req">*</span></label><input id="m-date" type="date" value="${today}"></div>
        </div>
        <div class="field-row">
          <div class="field"><label class="label">Penganjur</label><input id="m-org" type="text"></div>
          <div class="field"><label class="label">Tempat</label><input id="m-venue" type="text"></div>
        </div>
        <div class="field-row" style="grid-template-columns:1fr 1fr 1fr">
          <div class="field"><label class="label">Kapasiti</label><input id="m-cap" type="number" min="0"></div>
          <div class="field"><label class="label">Pendaftaran <span class="req">*</span></label><input id="m-reg" type="number" min="0"></div>
          <div class="field"><label class="label">Kehadiran <span class="req">*</span></label><input id="m-att" type="number" min="0"></div>
        </div>
        <div class="field-row">
          <div class="field"><label class="label">Bajet (RM)</label><input id="m-budget" type="number" min="0" step="0.01"></div>
          <div class="field"><label class="label">Perbelanjaan sebenar (RM)</label><input id="m-exp" type="number" min="0" step="0.01"></div>
        </div>
        <div class="hint">Rekod ini mempengaruhi unjuran kategori dan semakan risiko kewangan dalam audit.</div>`,
      footer: `<button class="btn" id="m-cancel">Batal</button><button class="btn btn-primary" id="m-save">Simpan</button>`,
      onMount: (m) => {
        m.querySelector('#m-cancel').onclick = closeModal;
        m.querySelector('#m-save').onclick = async (e) => {
          const restore = withLoading(e.currentTarget, 'Menyimpan…');
          try {
            await api.post('/api/programmes', {
              name: m.querySelector('#m-name').value,
              category: m.querySelector('#m-cat').value,
              start_at: m.querySelector('#m-date').value,
              organiser: m.querySelector('#m-org').value,
              venue: m.querySelector('#m-venue').value,
              venueCapacity: Number(m.querySelector('#m-cap').value) || null,
              registered: Number(m.querySelector('#m-reg').value),
              attended: Number(m.querySelector('#m-att').value),
              budget: m.querySelector('#m-budget').value ? Number(m.querySelector('#m-budget').value) : null,
              expenditure: m.querySelector('#m-exp').value ? Number(m.querySelector('#m-exp').value) : null,
            });
            closeModal();
            toast('Program ditambah.');
            render(root, { state });
          } catch (err) {
            toast(err.message, 'err');
            restore();
          }
        };
      },
    });
  });
}
