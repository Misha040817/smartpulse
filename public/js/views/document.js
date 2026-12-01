// SmartPulse - document editor (edit generated sections, versions, export)
import { api } from '../api.js';
import { markdownToHtml } from '../markdown.js';
import { esc, toast, dt, dOnly, rm, num, openModal, closeModal, confirmDialog, withLoading } from '../ui.js';

const highlight = (html) =>
  html.replace(/\[(?:MAKLUMAT BELUM LENGKAP|MISSING INFORMATION):[^\]]*\]/g, (m) => `<span class="placeholder-mark">${m}</span>`);

export async function render(root, { params, navigate }) {
  const id = params[0];
  if (!id) { navigate('#/documents'); return; }
  const { document: doc } = await api.get('/api/documents/' + id);
  const sections = doc.sections.map((s) => ({ ...s }));
  const dirty = new Set();

  const missingBanner = doc.missing.length ? `
    <div class="alert warn">
      <span class="ic">!</span>
      <div>
        <strong>${doc.missing.length} maklumat belum lengkap.</strong> Medan ini ditanda dalam dokumen dan tidak direka oleh AI:
        <ul>${doc.missing.map((m) => `<li>${esc(m.label || m.key)}</li>`).join('')}</ul>
      </div>
    </div>` : '';

  root.innerHTML = `
    <div class="doc-title-bar">
      <div style="min-width:280px">
        <div class="row" style="gap:8px;margin-bottom:6px">
          <span class="badge ${doc.status === 'approved' ? 'final' : doc.status === 'needs_revision' ? 'risk-sederhana' : 'draft'}" id="status-badge">${doc.status === 'approved' ? 'Diluluskan' : doc.status === 'needs_revision' ? 'Perlu semakan' : doc.status === 'submitted' ? 'Dihantar' : 'Draf'}</span>
          <span class="badge accent">${doc.language === 'en' ? 'English' : 'Bahasa Melayu'}</span>
          <span class="badge">${esc(doc.templateId)}</span>
        </div>
        <h1 id="doc-h1">${esc(doc.title)}</h1>
        <div class="meta">
          <span>${esc(doc.inputs.category || 'Tanpa kategori')}</span>
          ${doc.inputs.date ? `<span>${dOnly(doc.inputs.date)}</span>` : ''}
          <span>Dikemas kini ${dt(doc.updatedAt)}</span>
          <span>${doc.versions} versi</span>
        </div>
      </div>
      <div class="spacer"></div>
      <div class="row">
        <button class="btn" id="btn-preview">Pratonton</button>
        <button class="btn" id="btn-versions">Versi (${doc.versions})</button>
        <button class="btn" id="btn-docx">Word</button>
        <button class="btn" id="btn-pdf">PDF</button>
        <button class="btn btn-primary" id="btn-save">Simpan</button>
        <button class="icon-btn" id="btn-more" title="Lagi">⋯</button>
      </div>
    </div>
    ${missingBanner}

    <div class="doc-layout">
      <nav class="card doc-nav" id="doc-nav">
        <div class="hint" style="padding:4px 9px 8px">Seksyen</div>
        ${doc.sections.map((s) => `<a href="#sec-${s.id}" data-sec="${s.id}"><span>${s.no}</span>${esc(s.title)}</a>`).join('')}
        <div style="border-top:1px solid var(--line);margin:8px 4px 0;padding-top:8px">
          <button class="btn btn-sm btn-ghost" id="btn-final" style="width:100%;justify-content:flex-start">${doc.status === 'approved' ? '↩ Kembali ke draf' : '✓ Tandakan sebagai diluluskan'}</button>
        </div>
      </nav>

      <div>
        <div id="sections">
          ${doc.sections.map((s) => `
            <section class="card sec-card" id="sec-${s.id}" data-sec="${s.id}">
              <div class="sec-head">
                <div class="no">${s.no}</div>
                <h3>${esc(s.title)}</h3>
                <div class="spacer"></div>
                <button class="btn btn-sm btn-ghost" data-edit="${s.id}">Sunting</button>
              </div>
              <div class="sec-body" data-body="${s.id}">${highlight(markdownToHtml(s.body))}</div>
            </section>`).join('')}
        </div>
      </div>
    </div>
  `;

  // -------------------------------------------------- editing
  const setDirty = () => {
    const btn = root.querySelector('#btn-save');
    btn.classList.add('btn-primary');
    btn.innerHTML = 'Simpan •';
  };

  root.querySelector('#sections').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-edit]');
    if (!btn) return;
    const sid = btn.dataset.edit;
    const sec = sections.find((s) => s.id === sid);
    const bodyEl = root.querySelector(`[data-body="${sid}"]`);
    if (btn.dataset.mode === 'save') {
      const ta = bodyEl.querySelector('textarea');
      sec.body = ta.value;
      dirty.add(sid);
      bodyEl.innerHTML = highlight(markdownToHtml(sec.body));
      btn.textContent = 'Sunting';
      delete btn.dataset.mode;
      setDirty();
      return;
    }
    bodyEl.innerHTML = `<textarea spellcheck="false">${esc(sec.body)}</textarea>
      <div class="hint" style="margin-top:6px">Format Markdown ringkas: **tebal**, - senarai, | jadual |. Perubahan disimpan apabila anda klik Simpan.</div>`;
    btn.textContent = 'Selesai';
    btn.dataset.mode = 'save';
    bodyEl.querySelector('textarea').focus();
  });

  root.querySelector('#doc-nav').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-sec]');
    if (!a) return;
    e.preventDefault();
    root.querySelector('#sec-' + a.dataset.sec)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const persist = async ({ createVersion = false, note = null, status = doc.status } = {}) => {
    const res = await api.patch('/api/documents/' + id, {
      sections, status, createVersion, versionNote: note,
      inputs: doc.inputs, language: doc.language, templateId: doc.templateId,
    });
    Object.assign(doc, res.document);
    dirty.clear();
    const btn = root.querySelector('#btn-save');
    btn.classList.remove('btn-primary');
    btn.innerHTML = 'Simpan';
    root.querySelector('#status-badge').className = `badge ${doc.status === 'approved' ? 'final' : doc.status === 'needs_revision' ? 'risk-sederhana' : 'draft'}`;
    root.querySelector('#status-badge').textContent = doc.status === 'approved' ? 'Diluluskan' : doc.status === 'needs_revision' ? 'Perlu semakan' : doc.status === 'submitted' ? 'Dihantar' : 'Draf';
    return res.document;
  };

  root.querySelector('#btn-save').addEventListener('click', async (e) => {
    const restore = withLoading(e.currentTarget, 'Menyimpan…');
    try {
      // flush any open textarea
      root.querySelectorAll('[data-body] textarea').forEach((ta) => {
        const sid = ta.closest('[data-body]').dataset.body;
        const sec = sections.find((s) => s.id === sid);
        sec.body = ta.value;
      });
      await persist({ createVersion: true, note: 'Simpan manual' });
      toast('Dokumen disimpan (versi baharu dicipta).');
      render(root, { params, navigate });
    } catch (err) {
      toast('Gagal menyimpan: ' + err.message, 'err');
      restore();
    }
  });

  root.querySelector('#btn-final').addEventListener('click', async () => {
    const next = doc.status === 'approved' ? 'draft' : 'approved';
    await persist({ status: next, createVersion: true, note: next === 'approved' ? 'Ditandakan diluluskan' : 'Dibuka semula sebagai draf' });
    toast(next === 'approved' ? 'Dokumen ditandakan sebagai diluluskan.' : 'Dokumen kembali kepada draf.');
    render(root, { params, navigate });
  });

  // -------------------------------------------------- versions
  root.querySelector('#btn-versions').addEventListener('click', async () => {
    const { versions } = await api.get(`/api/documents/${id}/versions`);
    openModal({
      title: 'Sejarah versi',
      body: versions.length ? `<table class="table">
          <thead><tr><th class="num">Versi</th><th>Nota</th><th>Masa</th><th></th></tr></thead>
          <tbody>${versions.map((v, idx) => `<tr>
            <td class="num">v${v.version}${idx === 0 ? ' <span class="badge accent">terkini</span>' : ''}</td>
            <td>${esc(v.note || '—')}</td>
            <td>${dt(v.createdAt)}</td>
            <td style="text-align:right">${idx === 0 ? '' : `<button class="btn btn-sm" data-restore="${v.version}">Pulihkan</button>`}</td>
          </tr>`).join('')}</tbody>
        </table>` : '<p>Belum ada versi.</p>',
      onMount: (m) => {
        m.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-restore]');
          if (!b) return;
          const ok = await new Promise((resolve) => {
            const c = document.createElement('div');
            c.innerHTML = `<div class="overlay"><div class="modal"><div class="modal-body"><p>Pulihkan versi ${b.dataset.restore}? Versi semasa akan disimpan terlebih dahulu.</p><div class="row" style="justify-content:flex-end"><button class="btn" id="x">Batal</button><button class="btn btn-primary" id="y">Pulihkan</button></div></div></div></div>`;
            document.body.appendChild(c);
            c.querySelector('#x').onclick = () => { c.remove(); resolve(false); };
            c.querySelector('#y').onclick = () => { c.remove(); resolve(true); };
          });
          if (!ok) return;
          await api.post(`/api/documents/${id}/restore/${b.dataset.restore}`);
          closeModal();
          toast('Versi dipulihkan.');
          render(root, { params, navigate });
        });
      },
    });
  });

  // -------------------------------------------------- preview + export
  root.querySelector('#btn-preview').addEventListener('click', () => {
    openModal({
      title: 'Pratonton dokumen',
      wide: true,
      body: `<iframe src="/api/documents/${id}/preview" style="width:100%;height:70vh;border:1px solid var(--line);border-radius:10px;background:#fff"></iframe>`,
    });
  });

  const exportAs = async (format, btn) => {
    const restore = withLoading(btn, format === 'pdf' ? 'Menjana PDF…' : 'Menjana Word…');
    try {
      if (dirty.size) await persist({});
      const res = await api.post(`/api/documents/${id}/export`, { format });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.file;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast(`${format.toUpperCase()} siap dimuat turun (${(res.bytes / 1024).toFixed(0)} KB).`);
    } catch (err) {
      toast(err.message, 'err', 7000);
    } finally {
      restore();
    }
  };
  root.querySelector('#btn-pdf').addEventListener('click', (e) => exportAs('pdf', e.currentTarget));
  root.querySelector('#btn-docx').addEventListener('click', (e) => exportAs('docx', e.currentTarget));

  root.querySelector('#btn-more').addEventListener('click', () => {
    openModal({
      title: 'Tindakan dokumen',
      body: `
        <div class="rows">
          <button class="btn" id="m-savev" style="justify-content:flex-start">Simpan versi baharu (tanpa tukar kandungan)</button>
          <button class="btn" id="m-dup" style="justify-content:flex-start">Lihat maklumat program</button>
          <button class="btn btn-danger" id="m-del" style="justify-content:flex-start">Padam dokumen ini</button>
        </div>`,
      onMount: (m) => {
        m.querySelector('#m-savev').onclick = async () => {
          await api.post(`/api/documents/${id}/versions`, { note: 'Simpan manual' });
          closeModal();
          toast('Versi baharu disimpan.');
          render(root, { params, navigate });
        };
        m.querySelector('#m-dup').onclick = () => {
          const i = doc.inputs;
          openModal({
            title: 'Maklumat program',
            body: `<table class="table">${Object.entries({
              'Nama': i.name, 'Kategori': i.category, 'Penganjur': i.organiser, 'Tarikh': i.date,
              'Masa': [i.startTime, i.endTime].filter(Boolean).join(' – '), 'Tempat': i.venue,
              'Kapasiti': i.venueCapacity, 'Sasaran': i.targetGroup, 'Peserta dijangka': i.expectedParticipants,
              'Bajet': i.budget ? rm(i.budget) : '', 'Rujukan': i.refNo,
            }).filter(([, v]) => v).map(([k, v]) => `<tr><th style="width:32%">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`,
          });
        };
        m.querySelector('#m-del').onclick = async () => {
          const ok = await confirmDialog('Padam dokumen ini dan semua versinya?');
          if (!ok) return;
          await api.del('/api/documents/' + id);
          toast('Dokumen dipadam.');
          navigate('#/documents');
        };
      },
    });
  });

  // warn before leaving with unsaved edits
  window.onbeforeunload = () => (dirty.size ? 'Ada perubahan belum disimpan.' : null);
}
