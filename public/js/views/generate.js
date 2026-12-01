// SmartPulse - Module 1 form (paperwork generator)
import { api } from '../api.js';
import { esc, toast, withLoading, rm, num } from '../ui.js';

const LS_KEY = 'smartpulse.draft.v1';

const DEFAULT_DRAFT = {
  name: '', category: '', organiser: '',
  date: '', startTime: '', endTime: '',
  venue: '', venueCapacity: '', targetGroup: '', expectedParticipants: '',
  background: '', objectives: '', notes: '',
  budget: '',
  budgetRows: [{ item: '', qty: '', unitCost: '' }],
  committeeRows: [{ name: '', role: '' }],
  activityRows: [{ time: '', activity: '' }],
  refNo: '', preparedBy: '', preparedRole: '', approvedBy: '', approvedRole: '',
  language: 'ms', templateId: 'umk-rasmi', useLLM: true,
};

const REQUIRED = [
  ['name', 'Nama program'], ['category', 'Kategori program'], ['organiser', 'Penganjur'],
  ['date', 'Tarikh program'], ['venue', 'Tempat program'], ['background', 'Latar belakang program'],
  ['targetGroup', 'Kumpulan sasaran'], ['expectedParticipants', 'Jumlah peserta dijangka'],
  ['objectives', 'Objektif program'], ['budget', 'Anggaran perbelanjaan'],
];

export async function render(root, { state, navigate }) {
  const meta = state.meta || await api.get('/api/meta');
  let draft;
  try { draft = { ...DEFAULT_DRAFT, ...(JSON.parse(localStorage.getItem(LS_KEY)) || {}) }; } catch { draft = { ...DEFAULT_DRAFT }; }
  if (!Array.isArray(draft.budgetRows) || !draft.budgetRows.length) draft.budgetRows = [{ item: '', qty: '', unitCost: '' }];
  if (!Array.isArray(draft.committeeRows) || !draft.committeeRows.length) draft.committeeRows = [{ name: '', role: '' }];
  if (!Array.isArray(draft.activityRows) || !draft.activityRows.length) draft.activityRows = [{ time: '', activity: '' }];

  const templates = meta.templates || [];
  const tpl = templates.find((t) => t.id === draft.templateId) || templates[0] || {};

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>Penjana Kertas Kerja</h1>
        <div class="desc">Isi maklumat program. SmartPulse akan menjana kertas kerja 11 seksyen yang lengkap — dan menanda apa-apa maklumat yang tiada dan bukannya mereka-reka.</div>
      </div>
      <div class="right"><button class="btn btn-ghost" id="btn-reset">Kosongkan borang</button></div>
    </div>

    <div class="gen-layout">
      <form id="gen-form" class="card" autocomplete="off">
        <div class="form-section">
          <h3>1. Maklumat asas program</h3>
          <div class="lead">Maklumat rasmi yang akan muncul di muka depan kertas kerja.</div>
          <div class="field">
            <label class="label" for="f-name">Nama program <span class="req">*</span></label>
            <input id="f-name" data-k="name" type="text" placeholder="Contoh: Program Motivasi Kecemerlangan Akademik 2027" value="${esc(draft.name)}">
          </div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-category">Kategori <span class="req">*</span></label>
              <select id="f-category" data-k="category">
                <option value="">— Pilih kategori —</option>
                ${(meta.categories || []).map((c) => `<option value="${esc(c)}" ${draft.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label class="label" for="f-organiser">Penganjur <span class="req">*</span></label>
              <input id="f-organiser" data-k="organiser" type="text" placeholder="Contoh: Kelab Keusahawanan Siswa" value="${esc(draft.organiser)}">
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-date">Tarikh <span class="req">*</span></label>
              <input id="f-date" data-k="date" type="date" value="${esc(draft.date)}">
            </div>
            <div class="field">
              <label class="label" for="f-venue">Tempat <span class="req">*</span></label>
              <input id="f-venue" data-k="venue" type="text" placeholder="Contoh: Dewan Kuliah Utama, Kampus Kota" value="${esc(draft.venue)}">
            </div>
          </div>
          <div class="field-row" style="grid-template-columns:1fr 1fr 1fr">
            <div class="field">
              <label class="label" for="f-start">Masa mula</label>
              <input id="f-start" data-k="startTime" type="time" value="${esc(draft.startTime)}">
            </div>
            <div class="field">
              <label class="label" for="f-end">Masa tamat</label>
              <input id="f-end" data-k="endTime" type="time" value="${esc(draft.endTime)}">
            </div>
            <div class="field">
              <label class="label" for="f-cap">Kapasiti tempat</label>
              <input id="f-cap" data-k="venueCapacity" type="number" min="1" placeholder="orang" value="${esc(draft.venueCapacity)}">
            </div>
          </div>
        </div>

        <div class="form-section">
          <h3>2. Sasaran dan latar belakang</h3>
          <div class="lead">Ini adalah fakta yang akan digunakan oleh AI. Maklumat yang tidak diisi akan ditanda dalam dokumen.</div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-target">Kumpulan sasaran <span class="req">*</span></label>
              <input id="f-target" data-k="targetGroup" type="text" placeholder="Contoh: Pelajar tahun akhir FKP" value="${esc(draft.targetGroup)}">
            </div>
            <div class="field">
              <label class="label" for="f-expected">Bilangan peserta dijangka <span class="req">*</span></label>
              <input id="f-expected" data-k="expectedParticipants" type="number" min="1" placeholder="orang" value="${esc(draft.expectedParticipants)}">
            </div>
          </div>
          <div class="field">
            <label class="label" for="f-bg">Latar belakang / isu yang mendorong program <span class="req">*</span></label>
            <textarea id="f-bg" data-k="background" placeholder="Huraikan isu, data atau keadaan semasa yang menyebabkan program ini dicadangkan. Contoh: Kadar penyertaan pelajar tahun akhir menurun kepada 55% pada semester lepas...">${esc(draft.background)}</textarea>
          </div>
          <div class="field">
            <label class="label" for="f-obj">Objektif program <span class="req">*</span></label>
            <textarea id="f-obj" data-k="objectives" placeholder="Satu objektif setiap baris. Contoh:&#10;Meningkatkan motivasi pelajar tahun akhir&#10;Membina pelan tindakan akademik peribadi">${esc(draft.objectives)}</textarea>
            <div class="hint">Tulis satu objektif setiap baris — AI akan susun sebagai senarai bernombor.</div>
          </div>
        </div>

        <div class="form-section">
          <h3>3. Tentatif program <span class="req">*</span></h3>
          <div class="lead">Susunan aktiviti mengikut masa. Boleh tambah atau padam baris.</div>
          <div class="rows" id="rows-activity"></div>
          <button type="button" class="btn btn-sm" data-add="activityRows" style="margin-top:10px">+ Tambah aktiviti</button>
        </div>

        <div class="form-section">
          <h3>4. Jawatankuasa program <span class="req">*</span></h3>
          <div class="lead">Senarai nama dan jawatan. Gunakan jawatan rasmi yang digunakan oleh penganjur.</div>
          <div class="rows" id="rows-committee"></div>
          <button type="button" class="btn btn-sm" data-add="committeeRows" style="margin-top:10px">+ Tambah ahli jawatankuasa</button>
        </div>

        <div class="form-section">
          <h3>5. Anggaran perbelanjaan <span class="req">*</span></h3>
          <div class="lead">Jumlah keseluruhan dan butiran item. Butiran diperlukan supaya dokumen tidak mengandungi harga rekaan.</div>
          <div class="field">
            <label class="label" for="f-budget">Jumlah anggaran keseluruhan (RM)</label>
            <input id="f-budget" data-k="budget" type="number" min="0" step="0.01" placeholder="15000.00" value="${esc(draft.budget)}">
          </div>
          <div class="rows" id="rows-budget"></div>
          <div class="row" style="margin-top:10px">
            <button type="button" class="btn btn-sm" data-add="budgetRows">+ Tambah item</button>
            <div class="spacer"></div>
            <div class="hint" id="budget-sum"></div>
          </div>
          <div id="budget-warn"></div>
        </div>

        <div class="form-section">
          <h3>6. Tetapan dokumen</h3>
          <div class="lead">Rupa bentuk kertas kerja mengikut format institusi.</div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-lang">Bahasa dokumen</label>
              <select id="f-lang" data-k="language">
                <option value="ms" ${draft.language === 'ms' ? 'selected' : ''}>Bahasa Melayu</option>
                <option value="en" ${draft.language === 'en' ? 'selected' : ''}>English</option>
              </select>
            </div>
            <div class="field">
              <label class="label" for="f-tpl">Template institusi</label>
              <select id="f-tpl" data-k="templateId">
                ${templates.map((t) => `<option value="${t.id}" ${draft.templateId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="hint" id="tpl-note" style="margin:-4px 0 14px">${esc(tpl.note || '')}</div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-ref">Nombor rujukan</label>
              <input id="f-ref" data-k="refNo" type="text" placeholder="UMK/FKP/PROG/2027/014" value="${esc(draft.refNo)}">
            </div>
            <div class="field">
              <label class="label" for="f-notes">Nota tambahan untuk AI</label>
              <input id="f-notes" data-k="notes" type="text" placeholder="Pilihan" value="${esc(draft.notes)}">
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-prep">Disediakan oleh</label>
              <input id="f-prep" data-k="preparedBy" type="text" placeholder="Nama penyedia" value="${esc(draft.preparedBy)}">
            </div>
            <div class="field">
              <label class="label" for="f-prepr">Jawatan penyedia</label>
              <input id="f-prepr" data-k="preparedRole" type="text" placeholder="Setiausaha Program" value="${esc(draft.preparedRole)}">
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label class="label" for="f-appr">Disahkan oleh</label>
              <input id="f-appr" data-k="approvedBy" type="text" placeholder="Nama pengesah" value="${esc(draft.approvedBy)}">
            </div>
            <div class="field">
              <label class="label" for="f-apprr">Jawatan pengesah</label>
              <input id="f-apprr" data-k="approvedRole" type="text" placeholder="Penyelaras Program" value="${esc(draft.approvedRole)}">
            </div>
          </div>
          <label class="toggle" style="margin-top:6px">
            <input type="checkbox" id="f-llm" data-k="useLLM" ${draft.useLLM ? 'checked' : ''}>
            <span>Gunakan AI untuk menulis kandungan <span class="hint" style="display:inline">(jika dimatikan, draf asas daripada fakta sahaja)</span></span>
          </label>
        </div>
      </form>

      <aside class="gen-side">
        <div class="card side-block">
          <h4>Kelengkapan maklumat</h4>
          <div class="row" style="justify-content:space-between;margin-bottom:6px">
            <strong id="comp-label" style="font-size:20px">0%</strong>
            <span class="hint" id="comp-sub">0/13 medan wajib</span>
          </div>
          <div class="meter" id="comp-meter"><span style="width:0%"></span></div>
          <ul class="missing-list" id="missing-list" style="margin-top:12px"></ul>
        </div>

        <div class="card side-block">
          <h4>Penjanaan</h4>
          <div class="hint" style="margin-bottom:10px">
            ${state.health?.llm?.available ? `AI aktif: <strong>${esc(state.health.llm.model)}</strong>. Penjanaan mengambil 5–15 saat.` : 'Tiada kunci API dikesan — dokumen akan dijana dalam mod templat (tanpa AI).'}
          </div>
          <button class="btn btn-primary btn-lg" id="btn-generate" style="width:100%">Jana Kertas Kerja</button>
          <div class="hint" style="margin-top:9px">Semua maklumat yang tiada akan ditanda dalam dokumen sebagai <em>[MAKLUMAT BELUM LENGKAP]</em> — bukan direka.</div>
        </div>
      </aside>
    </div>
  `;

  const form = root.querySelector('#gen-form');
  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(draft)); } catch { /* ignore */ } };

  // -------------------------------------------------- rows
  const rowHtml = {
    committee: (r, i) => `<div class="row-item committee" data-row="committeeRows" data-i="${i}">
        <input type="text" data-f="name" placeholder="Nama penuh" value="${esc(r.name)}">
        <input type="text" data-f="role" placeholder="Jawatan" value="${esc(r.role)}">
        <button type="button" class="del" data-del="${i}" title="Padam">✕</button>
      </div>`,
    activity: (r, i) => `<div class="row-item activity" data-row="activityRows" data-i="${i}">
        <input type="text" data-f="time" placeholder="8.00 pagi" value="${esc(r.time)}">
        <input type="text" data-f="activity" placeholder="Aktiviti" value="${esc(r.activity)}">
        <button type="button" class="del" data-del="${i}" title="Padam">✕</button>
      </div>`,
    budget: (r, i) => {
      const t = Number(r.qty || 0) * Number(r.unitCost || 0);
      return `<div class="row-item budget" data-row="budgetRows" data-i="${i}">
        <input type="text" data-f="item" placeholder="Item perbelanjaan" value="${esc(r.item)}">
        <input type="number" data-f="qty" placeholder="Kuantiti" min="0" value="${esc(r.qty)}">
        <input type="number" data-f="unitCost" placeholder="Kos unit (RM)" min="0" step="0.01" value="${esc(r.unitCost)}">
        <div class="total">${t ? rm(t) : '—'}</div>
        <button type="button" class="del" data-del="${i}" title="Padam">✕</button>
      </div>`;
    },
  };

  const renderRows = () => {
    root.querySelector('#rows-committee').innerHTML = draft.committeeRows.map(rowHtml.committee).join('');
    root.querySelector('#rows-activity').innerHTML = draft.activityRows.map(rowHtml.activity).join('');
    root.querySelector('#rows-budget').innerHTML = draft.budgetRows.map(rowHtml.budget).join('');
  };

  const updateSummary = () => {
    const filled = REQUIRED.filter(([k]) => String(draft[k] ?? '').trim()).length;
    const hasBudgetRows = draft.budgetRows.some((r) => String(r.item || '').trim());
    const hasCommittee = draft.committeeRows.some((r) => String(r.name || '').trim());
    const hasActivity = draft.activityRows.some((r) => String(r.activity || '').trim());
    const extra = [hasBudgetRows, hasCommittee, hasActivity].filter(Boolean).length;
    const total = REQUIRED.length + 3;
    const score = Math.round(((filled + extra) / total) * 100);
    root.querySelector('#comp-label').textContent = score + '%';
    root.querySelector('#comp-sub').textContent = `${filled + extra}/${total} medan wajib`;
    const meter = root.querySelector('#comp-meter');
    meter.querySelector('span').style.width = score + '%';
    meter.className = 'meter' + (score < 60 ? ' warn' : '');

    const items = [
      ...REQUIRED.map(([k, label]) => [label, Boolean(String(draft[k] ?? '').trim())]),
      ['Butiran perbelanjaan', hasBudgetRows],
      ['Jawatankuasa', hasCommittee],
      ['Tentatif aktiviti', hasActivity],
    ];
    root.querySelector('#missing-list').innerHTML = items
      .map(([label, ok]) => `<li class="${ok ? 'done' : ''}">${esc(label)}</li>`).join('');

    const sum = draft.budgetRows.reduce((s, r) => s + Number(r.qty || 0) * Number(r.unitCost || 0), 0);
    const stated = Number(draft.budget || 0);
    root.querySelector('#budget-sum').textContent = `Jumlah butiran: ${rm(sum)}`;
    const warn = root.querySelector('#budget-warn');
    if (sum > 0 && stated > 0 && Math.abs(sum - stated) > 0.5) {
      warn.innerHTML = `<div class="alert warn" style="margin:12px 0 0"><span class="ic">!</span><div>Jumlah butiran (${rm(sum)}) tidak sama dengan jumlah anggaran (${rm(stated)}). AI akan menandakan perbezaan ${rm(Math.abs(stated - sum))} sebagai maklumat belum lengkap.</div></div>`;
    } else warn.innerHTML = '';
  };

  // -------------------------------------------------- events
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.k) {
      draft[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
      save();
      updateSummary();
      return;
    }
    const rowEl = el.closest('[data-row]');
    if (rowEl) {
      const key = rowEl.dataset.row;
      const i = Number(rowEl.dataset.i);
      draft[key][i][el.dataset.f] = el.value;
      save();
      if (key === 'budgetRows') {
        const t = Number(draft[key][i].qty || 0) * Number(draft[key][i].unitCost || 0);
        rowEl.querySelector('.total').textContent = t ? rm(t) : '—';
      }
      updateSummary();
    }
  });

  form.addEventListener('change', (e) => {
    if (e.target.id === 'f-tpl') {
      const t = templates.find((x) => x.id === e.target.value);
      root.querySelector('#tpl-note').textContent = t?.note || '';
    }
  });

  root.querySelectorAll('[data-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.add;
      const blank = key === 'committeeRows' ? { name: '', role: '' } : key === 'activityRows' ? { time: '', activity: '' } : { item: '', qty: '', unitCost: '' };
      draft[key].push(blank);
      save();
      renderRows();
      updateSummary();
    });
  });

  form.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const rowEl = del.closest('[data-row]');
    const key = rowEl.dataset.row;
    const i = Number(rowEl.dataset.i);
    if (draft[key].length > 1) draft[key].splice(i, 1);
    else draft[key] = [key === 'committeeRows' ? { name: '', role: '' } : key === 'activityRows' ? { time: '', activity: '' } : { item: '', qty: '', unitCost: '' }];
    save();
    renderRows();
    updateSummary();
  });

  root.querySelector('#btn-reset').addEventListener('click', () => {
    if (!confirm('Kosongkan semua medan borang?')) return;
    draft = { ...DEFAULT_DRAFT, budgetRows: [{ item: '', qty: '', unitCost: '' }], committeeRows: [{ name: '', role: '' }], activityRows: [{ time: '', activity: '' }] };
    save();
    render(root, { state, navigate });
  });

  root.querySelector('#btn-generate').addEventListener('click', async (e) => {
    if (!String(draft.name).trim()) {
      toast('Nama program diperlukan.', 'warn');
      root.querySelector('#f-name').focus();
      return;
    }
    const restore = withLoading(e.currentTarget, 'Menjana kertas kerja…');
    try {
      const inputs = {
        ...draft,
        venueCapacity: draft.venueCapacity ? Number(draft.venueCapacity) : null,
        expectedParticipants: draft.expectedParticipants ? Number(draft.expectedParticipants) : null,
        budget: draft.budget ? Number(draft.budget) : null,
        budgetRows: draft.budgetRows.filter((r) => String(r.item || '').trim()).map((r) => ({ ...r, qty: Number(r.qty || 0), unitCost: Number(r.unitCost || 0) })),
        committeeRows: draft.committeeRows.filter((r) => String(r.name || '').trim()),
        activityRows: draft.activityRows.filter((r) => String(r.activity || '').trim()),
      };
      const res = await api.post('/api/generate', {
        inputs,
        language: draft.language,
        templateId: draft.templateId,
        useLLM: draft.useLLM,
      });
      const g = res.generation;
      if (g.fallback) toast('Dokumen dijana dalam mod templat (tanpa AI). ' + (g.reason ? String(g.reason).slice(0, 90) : ''), 'warn', 7000);
      else toast(`Kertas kerja dijana dengan ${g.model} dalam ${(g.durationMs / 1000).toFixed(1)}s.`);
      if (res.document.missing.length) toast(`${res.document.missing.length} medan belum lengkap ditanda dalam dokumen.`, 'warn', 6000);
      navigate('#/documents/' + res.document.id);
    } catch (err) {
      toast('Gagal menjana: ' + err.message, 'err', 7000);
      restore();
    }
  });

  renderRows();
  updateSummary();
}
