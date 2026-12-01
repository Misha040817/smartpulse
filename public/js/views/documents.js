// SmartPulse - documents library
import { api } from '../api.js';
import { esc, toast, dt, dOnly, confirmDialog } from '../ui.js';

export async function render(root, { navigate }) {
  const { documents } = await api.get('/api/documents');
  let filter = 'all';
  let q = '';

  const paint = () => {
    const list = documents.filter((d) => (filter === 'all' ? true : d.status === filter))
      .filter((d) => !q || (d.title + ' ' + (d.category || '')).toLowerCase().includes(q.toLowerCase()));
    root.querySelector('#doc-rows').innerHTML = list.length ? list.map((d) => `
      <tr data-id="${d.id}" style="cursor:pointer">
        <td><strong>${esc(d.title)}</strong>
          <div class="hint">${esc(d.category || 'Tanpa kategori')}${d.programmeDate ? ' · ' + dOnly(d.programmeDate) : ''}</div>
        </td>
        <td><span class="badge ${d.status === 'approved' ? 'final' : d.status === 'needs_revision' ? 'risk-sederhana' : 'draft'}">${d.status === 'approved' ? 'Diluluskan' : d.status === 'needs_revision' ? 'Perlu semakan' : d.status === 'submitted' ? 'Dihantar' : 'Draf'}</span></td>
        <td>${d.missingCount ? `<span class="badge risk-sederhana">${d.missingCount} tiada</span>` : '<span class="badge accent">Lengkap</span>'}</td>
        <td class="mono">${esc(d.model || '—')}</td>
        <td class="num">${d.versions}</td>
        <td>${dt(d.updatedAt)}</td>
        <td style="text-align:right;white-space:nowrap">
          <button class="btn btn-sm" data-open="${d.id}">Buka</button>
          <button class="btn btn-sm btn-danger" data-del="${d.id}">Padam</button>
        </td>
      </tr>`).join('') : `<tr><td colspan="7"><div class="empty"><div class="big">▤</div><p>Tiada dokumen sepadan.</p></div></td></tr>`;
  };

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Dokumen Saya</h1>
        <div class="desc">Semua kertas kerja yang dijana atau disunting. Setiap simpanan versi boleh dipulihkan.</div>
      </div>
      <div class="right"><a class="btn btn-primary" href="#/generate">+ Kertas Kerja Baharu</a></div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="row" style="gap:8px">
          <button class="btn btn-sm ${filter === 'all' ? 'btn-primary' : ''}" data-filter="all">Semua (${documents.length})</button>
          <button class="btn btn-sm ${filter === 'draft' ? 'btn-primary' : ''}" data-filter="draft">Draf (${documents.filter((d) => d.status === 'draft').length})</button>
          <button class="btn btn-sm ${filter === 'needs_revision' ? 'btn-primary' : ''}" data-filter="needs_revision">Perlu semakan (${documents.filter((d) => d.status === 'needs_revision').length})</button>
          <button class="btn btn-sm ${filter === 'approved' ? 'btn-primary' : ''}" data-filter="approved">Diluluskan (${documents.filter((d) => d.status === 'approved').length})</button>
        </div>
        <div class="right"><input type="search" id="doc-q" placeholder="Cari dokumen…" style="width:230px"></div>
      </div>
      <table class="table">
        <thead><tr><th>Program</th><th>Status</th><th>Kelengkapan</th><th>Model</th><th class="num">Versi</th><th>Dikemas kini</th><th></th></tr></thead>
        <tbody id="doc-rows"></tbody>
      </table>
    </div>
  `;

  paint();

  root.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    root.querySelectorAll('[data-filter]').forEach((x) => x.classList.toggle('btn-primary', x.dataset.filter === filter));
    paint();
  }));
  root.querySelector('#doc-q').addEventListener('input', (e) => { q = e.target.value; paint(); });

  root.querySelector('#doc-rows').addEventListener('click', async (e) => {
    const open = e.target.closest('[data-open]');
    if (open) { navigate('#/documents/' + open.dataset.open); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      const d = documents.find((x) => x.id === del.dataset.del);
      const ok = await confirmDialog(`Padam "${d?.title}"? Semua versi akan dipadam bersama.`, { confirmText: 'Padam dokumen' });
      if (!ok) return;
      await api.del('/api/documents/' + del.dataset.del);
      toast('Dokumen dipadam.');
      render(root, { navigate });
      return;
    }
    const row = e.target.closest('tr[data-id]');
    if (row) navigate('#/documents/' + row.dataset.id);
  });
}
