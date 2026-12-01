// SmartPulse - historical programme data
import { api } from '../api.js';
import { esc, toast, num, rm, pct, dOnly, openModal, closeModal, withLoading } from '../ui.js';

export async function render(root, { state }) {
  const meta = state.meta || await api.get('/api/meta');
  const cats = meta.categories || [];
  const { programmes } = await api.get('/api/programmes');
  let catFilter = '';
  let q = '';

  const rowsFor = () => programmes
    .filter((p) => !catFilter || p.category === catFilter)
    .filter((p) => !q || (p.name + p.organiser + p.venue).toLowerCase().includes(q.toLowerCase()));

  const paint = () => {
    const rows = rowsFor();
    root.querySelector('#hist-rows').innerHTML = rows.length ? rows.map((p) => {
      const rate = p.registered ? p.attended / p.registered : 0;
      return `<tr>
        <td><strong>${esc(p.name)}</strong><div class="hint">${esc(p.organiser || '')}</div></td>
        <td>${esc(p.category)}</td>
        <td>${dOnly(p.start_at)}</td>
        <td>${esc(p.venue || '—')}</td>
        <td class="num">${num(p.venue_capacity)}</td>
        <td class="num">${num(p.registered)}</td>
        <td class="num">${num(p.attended)}</td>
        <td class="num">${pct(rate)}</td>
        <td class="num">${rm(p.expenditure)}</td>
      </tr>`;
    }).join('') : `<tr><td colspan="9"><div class="empty">Tiada rekod sepadan.</div></td></tr>`;
    root.querySelector('#hist-count').textContent = `${rows.length} daripada ${programmes.length} rekod`;
  };

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Data Sejarah</h1>
        <div class="desc">Rekod program lepas yang menjadi asas ramalan. Semakin lengkap data, semakin tepat unjuran.</div>
      </div>
      <div class="right"><button class="btn btn-primary" id="btn-add">+ Tambah rekod</button></div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="row" style="gap:8px">
          <select id="f-cat" style="width:200px">
            <option value="">Semua kategori</option>
            ${cats.map((c) => `<option>${esc(c)}</option>`).join('')}
          </select>
          <input type="search" id="f-q" placeholder="Cari nama, penganjur, tempat…" style="width:260px">
        </div>
        <div class="right"><span class="hint" id="hist-count"></span></div>
      </div>
      <div style="overflow:auto">
        <table class="table">
          <thead><tr><th>Program</th><th>Kategori</th><th>Tarikh</th><th>Tempat</th><th class="num">Kapasiti</th><th class="num">Daftar</th><th class="num">Hadir</th><th class="num">Kadar</th><th class="num">Perbelanjaan</th></tr></thead>
          <tbody id="hist-rows"></tbody>
        </table>
      </div>
    </div>
  `;

  paint();
  root.querySelector('#f-cat').addEventListener('change', (e) => { catFilter = e.target.value; paint(); });
  root.querySelector('#f-q').addEventListener('input', (e) => { q = e.target.value; paint(); });

  root.querySelector('#btn-add').addEventListener('click', () => {
    const today = new Date().toISOString().slice(0, 10);
    openModal({
      title: 'Tambah rekod program lepas',
      body: `
        <div class="field"><label class="label">Nama program <span class="req">*</span></label><input id="m-name" type="text"></div>
        <div class="field-row">
          <div class="field"><label class="label">Kategori <span class="req">*</span></label>
            <select id="m-cat">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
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
        <div class="hint">Rekod ini akan terus mempengaruhi unjuran kategori berkenaan.</div>`,
      footer: `<button class="btn" id="m-cancel">Batal</button><button class="btn btn-primary" id="m-save">Simpan rekod</button>`,
      onMount: (m) => {
        m.querySelector('#m-cancel').onclick = closeModal;
        m.querySelector('#m-save').onclick = async (e) => {
          const restore = withLoading(e.currentTarget, 'Menyimpan…');
          try {
            const payload = {
              name: m.querySelector('#m-name').value,
              category: m.querySelector('#m-cat').value,
              date: m.querySelector('#m-date').value,
              start_at: m.querySelector('#m-date').value,
              organiser: m.querySelector('#m-org').value,
              venue: m.querySelector('#m-venue').value,
              venueCapacity: Number(m.querySelector('#m-cap').value) || null,
              registered: Number(m.querySelector('#m-reg').value),
              attended: Number(m.querySelector('#m-att').value),
              budget: m.querySelector('#m-budget').value ? Number(m.querySelector('#m-budget').value) : null,
              expenditure: m.querySelector('#m-exp').value ? Number(m.querySelector('#m-exp').value) : null,
            };
            if (!payload.name) throw new Error('Nama program diperlukan.');
            if (!payload.registered) throw new Error('Pendaftaran mesti lebih daripada 0.');
            await api.post('/api/programmes', payload);
            closeModal();
            toast('Rekod ditambah. Model ramalan dikemas kini.');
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
