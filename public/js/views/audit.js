// SmartPulse - Module 3: AI Paperwork Audit (upload / SmartPulse document / guidelines)
import { api } from '../api.js';
import { esc, toast, dt, withLoading, openModal, closeModal } from '../ui.js';

const SEV = { high: ['Tinggi', 'risk-tinggi'], medium: ['Sederhana', 'risk-sederhana'], low: ['Rendah', 'risk-rendah'] };
const STATUS = {
  PASS: ['PASS', 'final'],
  NEEDS_REVISION: ['NEEDS REVISION', 'risk-sederhana'],
  HIGH_RISK: ['HIGH RISK', 'risk-tinggi'],
  NOT_VERIFIED: ['NOT VERIFIED', 'risk-sederhana'],
};
const CAT_LABEL = { completeness: 'Kelengkapan', financial: 'Kewangan', compliance: 'Pematuhan', content: 'Kandungan', risk: 'Risiko' };

const scoreColor = (s) => (s === null || s === undefined ? '#64748b' : s >= 90 ? '#15803d' : s >= 70 ? '#b45309' : '#b42318');

export async function render(root) {
  const [docsRes, statusRes, guidesRes, auditsRes] = await Promise.all([
    api.get('/api/documents').catch(() => ({ documents: [] })),
    api.get('/api/audit/status').catch(() => ({})),
    api.get('/api/guidelines').catch(() => ({ guidelines: [] })),
    api.get('/api/audits').catch(() => ({ audits: [] })),
  ]);
  const docs = docsRes.documents || [];
  const guides = guidesRes.guidelines || [];
  const audits = auditsRes.audits || [];
  let source = 'smartpulse';
  let file = null;
  let busy = false;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>AI Paperwork Audit</h1>
        <div class="desc">Audit kertas kerja sebelum penyerahan: kelengkapan, kewangan, pematuhan, kandungan dan risiko — dengan skor rubrik yang telus.</div>
      </div>
      <div class="right"><span class="chip ${statusRes.status === 'active' ? 'ok' : 'warn'}">Modul 3 ${statusRes.status === 'active' ? 'aktif' : 'tidak aktif'}</span></div>
    </div>

    <div class="audit-layout">
      <div class="card">
        <div class="card-head"><div><h3>Sumber dokumen</h3><div class="sub">Pilih kertas kerja dalam sistem atau muat naik fail</div></div></div>
        <div class="card-pad">
          <div class="seg" id="src-seg">
            <button class="seg-btn active" data-src="smartpulse">Dokumen SmartPulse</button>
            <button class="seg-btn" data-src="upload">Muat naik PDF / DOCX</button>
          </div>

          <div id="pane-smartpulse" style="margin-top:14px">
            ${docs.length ? `
              <div class="field">
                <label class="label" for="f-doc">Kertas kerja</label>
                <select id="f-doc">
                  ${docs.map((d) => `<option value="${d.id}">${esc(d.title)} — ${d.missingCount ? d.missingCount + ' medan tiada' : 'lengkap'}</option>`).join('')}
                </select>
              </div>` : '<div class="empty">Belum ada kertas kerja. Jana dahulu di Penjana Kertas Kerja.</div>'}
          </div>

          <div id="pane-upload" style="display:none;margin-top:14px">
            <div class="upload-zone" id="drop">
              <div style="font-size:22px;margin-bottom:6px">⇪</div>
              <div><strong>Lepas fail di sini</strong> atau klik untuk pilih</div>
              <div class="hint">PDF atau DOCX · maksimum 8 MB · teks mesti boleh dibaca</div>
              <input type="file" id="file-input" accept=".pdf,.docx,.txt" style="display:none">
            </div>
            <div id="file-info" class="hint" style="margin-top:8px"></div>
          </div>

          <label class="toggle" style="margin-top:16px">
            <input type="checkbox" id="use-llm" checked>
            <span>Analisis AI (tatabahasa &amp; kejelasan) <span class="hint" style="display:inline">— enjin peraturan sentiasa dijalankan</span></span>
          </label>

          <button class="btn btn-primary btn-lg" id="run" style="width:100%;margin-top:14px">Jalankan Audit</button>
          <div class="hint" style="margin-top:9px">Skor audit: kelengkapan 30 · kewangan 25 · pematuhan 20 · kandungan 15 · risiko 10.</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div><h3>Garis panduan institusi</h3><div class="sub">${guides.length ? guides.length + ' dokumen aktif' : 'Tiada — pematuhan formal tidak dapat disahkan'}</div></div>
          <div class="right"><button class="btn btn-sm" id="btn-guide">Muat naik</button></div>
        </div>
        <div class="card-pad" style="padding-top:8px">
          ${guides.length ? guides.map((g) => `
            <div class="setting-row">
              <div class="body"><strong>${esc(g.title)}</strong><span>${esc(g.source_filename || 'teks')} · ${(g.chars / 1000).toFixed(1)}k aksara</span></div>
              <button class="btn btn-sm btn-danger" data-del-guide="${g.id}">Buang</button>
            </div>`).join('') : `
            <div class="alert warn" style="margin:0"><span class="ic">!</span><div>Tiada garis panduan dimuat naik. Audit tetap berjalan, tetapi kategori <strong>Pematuhan</strong> akan dikurangkan secara neutral dan dinyatakan sebagai <em>tidak dapat disahkan</em> — bukan kegagalan dokumen.</div></div>`}
        </div>
      </div>
    </div>

    <div id="report"></div>

    <div class="card" style="margin-top:16px">
      <div class="card-head"><div><h3>Audit terkini</h3><div class="sub">${audits.length} laporan disimpan</div></div></div>
      ${audits.length ? `<table class="table">
        <thead><tr><th>Dokumen</th><th>Status</th><th class="num">Skor</th><th class="num">Pematuhan</th><th>Risiko</th><th>Tarikh</th><th></th></tr></thead>
        <tbody>${audits.slice(0, 8).map((a) => `<tr>
          <td><strong>${esc(a.sourceName || a.documentTitle || 'Dokumen')}</strong><div class="hint">${esc(a.sourceType)}</div></td>
          <td><span class="badge ${STATUS[a.status]?.[1] || ''}">${esc(a.status)}</span></td>
          <td class="num"><strong>${a.score === null || a.score === undefined ? '—' : a.score}</strong></td>
          <td class="num">${a.compliance ?? '—'}${a.compliance === null || a.compliance === undefined ? '' : '%'}</td>
          <td>${esc(a.riskLevel || '—')}</td>
          <td>${dt(a.createdAt)}</td>
          <td style="text-align:right"><button class="btn btn-sm" data-open="${a.id}">Lihat</button></td>
        </tr>`).join('')}</tbody>
      </table>` : '<div class="empty">Belum ada audit dijalankan.</div>'}
    </div>

    <div class="card card-pad" style="margin-top:14px">
      <div class="hint"><strong>Penafian:</strong> Audit AI bersifat nasihat. Semua penemuan perlu disemak oleh manusia dan kelulusan akhir mesti dibuat oleh pentadbir yang diberi kuasa. Tiada polisi institusi direka oleh sistem — jika garis panduan tiada, pematuhan formal tidak dapat disahkan.</div>
    </div>
  `;

  const reportEl = root.querySelector('#report');

  // -------------------------------------------------- source switching
  root.querySelector('#src-seg').addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    source = b.dataset.src;
    root.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    root.querySelector('#pane-smartpulse').style.display = source === 'smartpulse' ? '' : 'none';
    root.querySelector('#pane-upload').style.display = source === 'upload' ? '' : 'none';
  });

  const drop = root.querySelector('#drop');
  const fileInput = root.querySelector('#file-input');
  const setFile = (f) => {
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { toast('Fail melebihi 8 MB.', 'err'); return; }
    file = f;
    root.querySelector('#file-info').innerHTML = `<strong>${esc(f.name)}</strong> · ${(f.size / 1024).toFixed(0)} KB`;
  };
  drop.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => setFile(e.target.files[0]));
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
  drop.addEventListener('drop', (e) => setFile(e.dataTransfer.files?.[0]));

  // -------------------------------------------------- run audit
  root.querySelector('#run').addEventListener('click', async (e) => {
    if (busy) return;
    const useLLM = root.querySelector('#use-llm').checked;
    let payload = { useLLM };
    if (source === 'smartpulse') {
      const sel = root.querySelector('#f-doc');
      if (!sel?.value) { toast('Tiada dokumen untuk diaudit.', 'warn'); return; }
      payload.documentId = sel.value;
    } else {
      if (!file) { toast('Muat naik fail PDF atau DOCX dahulu.', 'warn'); return; }
      const b64 = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result).split(',')[1]);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      payload = { ...payload, filename: file.name, contentBase64: b64 };
    }

    busy = true;
    const restore = withLoading(e.currentTarget, 'Menganalisis dokumen…');
    reportEl.innerHTML = `<div class="card card-pad" style="margin-top:16px"><div class="skeleton" style="height:16px;width:40%;margin-bottom:10px"></div><div class="skeleton" style="height:120px"></div></div>`;
    try {
      const { report } = await api.post('/api/audit', payload);
      paintReport(report);
      toast(`Audit selesai: ${report.status} · skor ${report.score}/100`);
      const latest = await api.get('/api/audits').catch(() => null);
      if (latest && latest.audits?.length) {
        const tbody = root.querySelector('table.table tbody');
        if (tbody) {
          const a = latest.audits[0];
          tbody.insertAdjacentHTML('afterbegin', `<tr>
            <td><strong>${esc(a.sourceName || a.documentTitle || 'Dokumen')}</strong><div class="hint">${esc(a.sourceType)}</div></td>
            <td><span class="badge ${STATUS[a.status]?.[1] || ''}">${esc(a.status)}</span></td>
            <td class="num"><strong>${a.score}</strong></td>
            <td class="num">${a.compliance ?? '—'}%</td>
            <td>${esc(a.riskLevel || '—')}</td>
            <td>${dt(a.createdAt)}</td>
            <td style="text-align:right"><button class="btn btn-sm" data-open="${a.id}">Lihat</button></td></tr>`);
        }
      }
    } catch (err) {
      reportEl.innerHTML = `<div class="alert danger" style="margin-top:16px"><span class="ic">!</span><div><strong>Audit gagal.</strong><br>${esc(err.message)}</div></div>`;
    } finally {
      busy = false;
      restore();
    }
  });

  // -------------------------------------------------- report rendering
  function paintReport(r) {
    const st = STATUS[r.status] || ['—', ''];
    const findings = r.findings || [];
    const byCat = ['completeness', 'financial', 'compliance', 'content', 'risk'].map((k) => ({
      key: k, label: CAT_LABEL[k], items: findings.filter((f) => f.category === k),
    }));
    const rubric = r.rubric || [];

    reportEl.innerHTML = `
      <div class="card" style="margin-top:16px" id="report-card">
        <div class="card-head">
          <div><h3>Laporan audit</h3><div class="sub">${esc(r.sourceName || 'Dokumen')} · ${dt(r.createdAt || new Date().toISOString())}</div></div>
          <div class="right">
            <span class="badge ${st[1]}">${st[0]}</span>
            ${r.documentId ? `<a class="btn btn-sm" href="#/documents/${r.documentId}">Buka dokumen</a>` : ''}
          </div>
        </div>
        <div class="card-pad">
          <div class="report-top">
            <div class="score-ring big" style="background:conic-gradient(${r.score === null ? '#64748b' : scoreColor(r.score)} ${(r.score ?? 0) * 3.6}deg, var(--line) 0);">
              <div class="score-inner"><strong>${r.score === null ? '—' : r.score}</strong><span>${r.score === null ? 'tiada skor akhir' : '/100'}</span></div>
            </div>
            <div class="report-meta">
              <div class="rm"><span>Status</span><strong style="color:${r.score === null ? 'var(--warn)' : scoreColor(r.score)}">${esc(r.status === 'NOT_VERIFIED' ? 'NOT VERIFIED' : r.status)}</strong></div>
              <div class="rm"><span>${r.score === null ? 'Subtotal' : 'Pematuhan'}</span><strong>${r.score === null ? `${r.subtotal ?? '—'}/75` : `${r.compliancePct ?? 0}%`}</strong></div>
              <div class="rm"><span>Risiko</span><strong>${esc(r.riskLevel)}</strong></div>
              <div class="rm"><span>Penemuan</span><strong>${findings.length}</strong></div>
            </div>
          </div>
          <p style="margin:14px 0 4px">${esc(r.summary)}</p>
          ${r.status === 'NOT_VERIFIED' ? '<div class="alert warn" style="margin-top:10px"><span class="ic">!</span><div>Tiada garis panduan institusi dimuat naik — kategori <strong>Pematuhan: NOT VERIFIED</strong>. Hanya subtotal 75 markah dilaporkan; tiada skor akhir atau status PASS dikeluarkan.</div></div>' : ''}
          ${r.meta?.llmReason ? `<div class="hint">Analisis AI tidak dijalankan: ${esc(String(r.meta.llmReason).slice(0, 120))}</div>` : ''}
          ${r.meta?.injectionFlags?.length ? '<div class="alert danger" style="margin-top:10px"><span class="ic">!</span><div>Kandungan menyerupai arahan sistem dikesan dan dineutralkan sebelum analisis.</div></div>' : ''}
        </div>

        <div class="card-pad" style="border-top:1px solid var(--line)">
          <h4 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:10px">Rubrik skor</h4>
          ${rubric.map((x) => `
            <div class="rubric-row">
              <div class="rubric-head"><span>${esc(x.label)}</span><span class="mono">${r.status === 'NOT_VERIFIED' && x.key === 'compliance' ? 'NOT VERIFIED' : `${x.score}/${x.weight}`}</span></div>
              <div class="meter"><span style="width:${r.status === 'NOT_VERIFIED' && x.key === 'compliance' ? 100 : (x.score / x.weight) * 100}%;background:${r.status === 'NOT_VERIFIED' && x.key === 'compliance' ? 'repeating-linear-gradient(45deg,#94a3b8,#94a3b8 6px,#cbd5e1 6px,#cbd5e1 12px)' : x.score / x.weight > 0.75 ? 'linear-gradient(90deg,#0f766e,#34d399)' : x.score / x.weight > 0.45 ? 'linear-gradient(90deg,#b45309,#f59e0b)' : 'linear-gradient(90deg,#b42318,#f87171)'}"></span></div>
              ${x.deduction ? `<div class="hint" style="margin-top:2px">Potongan ${x.deduction} mata</div>` : ''}
            </div>`).join('')}
        </div>

        <div class="card-pad" style="border-top:1px solid var(--line)">
          <h4 style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:8px">Penemuan &amp; tindakan pembetulan</h4>
          ${findings.length ? byCat.filter((g) => g.items.length).map((g) => `
            <div class="finding-group">
              <div class="fg-head">${esc(g.label)} <span class="badge">${g.items.length}</span></div>
              ${g.items.map((f) => `
                <div class="finding">
                  <div class="finding-top">
                    <span class="sev ${esc(f.severity)}">${SEV[f.severity]?.[0] || f.severity}</span>
                    <strong>${esc(f.finding)}</strong>
                    ${f.code ? `<span class="hint mono">${esc(f.code)}</span>` : ''}
                  </div>
                  <div class="finding-body">${esc(f.explanation)}</div>
                  <div class="finding-cols">
                    <div><span class="hint">Rujukan</span><div>${esc(f.reference)}</div></div>
                    <div><span class="hint">Tindakan</span><div>${esc(f.recommendation)}</div></div>
                  </div>
                </div>`).join('')}
            </div>`).join('') : '<div class="empty">Tiada penemuan. Dokumen memenuhi semakan automatik.</div>'}
        </div>

        <div class="card-pad" style="border-top:1px solid var(--line)">
          <div class="hint">
            Enjin peraturan: kelengkapan, kewangan, pematuhan, kandungan, risiko${r.meta?.llmModel ? ` · AI: ${esc(r.meta.llmModel)}` : ''}.
            ${r.meta?.words ? `Dokumen: ${r.meta.words} patah perkataan, ${r.meta.sectionsFound} seksyen dikesan.` : ''}
            ${r.meta?.sectionsMissing?.length ? `Tiada: ${r.meta.sectionsMissing.join(', ')}.` : ''}
          </div>
          <div class="hint" style="margin-top:6px"><strong>Penafian:</strong> keputusan ini nasihat automatik. Kelulusan akhir tertakluk kepada semakan manusia.</div>
        </div>
      </div>`;
    reportEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // -------------------------------------------------- open existing report
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-open]');
    if (!b) return;
    try {
      const { report } = await api.get('/api/audit/' + b.dataset.open);
      paintReport(report);
    } catch (err) { toast(err.message, 'err'); }
  });

  // -------------------------------------------------- guidelines
  root.querySelector('#btn-guide').addEventListener('click', () => {
    openModal({
      title: 'Muat naik garis panduan institusi',
      body: `
        <div class="alert info" style="margin-bottom:12px"><span class="ic">i</span><div>Muat naik hanya dokumen garis panduan rasmi institusi anda. Sistem tidak mencipta polisi.</div></div>
        <div class="field"><label class="label">Tajuk garis panduan <span class="req">*</span></label><input id="g-title" type="text" placeholder="Garis Panduan Penyediaan Kertas Kerja Program 2026"></div>
        <div class="field"><label class="label">Fail (PDF/DOCX) atau teks</label><input id="g-file" type="file" accept=".pdf,.docx,.txt"></div>
        <div class="field"><label class="label">Atau tampal teks</label><textarea id="g-text" placeholder="Tampal kandungan garis panduan…"></textarea></div>`,
      footer: `<button class="btn" id="g-cancel">Batal</button><button class="btn btn-primary" id="g-save">Simpan</button>`,
      onMount: (m) => {
        m.querySelector('#g-cancel').onclick = closeModal;
        m.querySelector('#g-save').onclick = async (e) => {
          const restore = withLoading(e.currentTarget, 'Menyimpan…');
          try {
            const title = m.querySelector('#g-title').value.trim();
            if (!title) throw new Error('Tajuk diperlukan.');
            const f = m.querySelector('#g-file').files?.[0];
            const text = m.querySelector('#g-text').value.trim();
            const payload = { title };
            if (f) {
              payload.filename = f.name;
              payload.contentBase64 = await new Promise((res, rej) => {
                const r = new FileReader();
                r.onload = () => res(String(r.result).split(',')[1]);
                r.onerror = rej;
                r.readAsDataURL(f);
              });
            } else if (text) payload.text = text;
            else throw new Error('Sediakan fail atau teks garis panduan.');
            await api.post('/api/guidelines', payload);
            closeModal();
            toast('Garis panduan disimpan.');
            render(root);
          } catch (err) { toast(err.message, 'err'); restore(); }
        };
      },
    });
  });

  root.addEventListener('click', async (e) => {
    const d = e.target.closest('[data-del-guide]');
    if (!d) return;
    try {
      await api.del('/api/guidelines/' + d.dataset.del);
      toast('Garis panduan dibuang.');
      render(root);
    } catch (err) { toast(err.message, 'err'); }
  });
}
