// SmartPulse - Module 1: AI Paperwork Generator
// LLM writes the prose; deterministic code enforces structure, numbering and "never invent facts" rules.
import { chatJSON, parseJsonLoose, llmAvailable, llmConfig } from './llm.js';

export const SECTIONS = [
  { id: 'tajuk', no: 1, ms: 'Tajuk Program', en: 'Programme Title' },
  { id: 'latar_belakang', no: 2, ms: 'Latar Belakang', en: 'Background' },
  { id: 'pengenalan', no: 3, ms: 'Pengenalan', en: 'Introduction' },
  { id: 'objektif', no: 4, ms: 'Objektif Program', en: 'Programme Objectives' },
  { id: 'tarikh_masa_tempat', no: 5, ms: 'Tarikh, Masa dan Tempat', en: 'Date, Time and Venue' },
  { id: 'kumpulan_sasaran', no: 6, ms: 'Kumpulan Sasaran', en: 'Target Group' },
  { id: 'tentatif', no: 7, ms: 'Tentatif Program', en: 'Programme Itinerary' },
  { id: 'jawatankuasa', no: 8, ms: 'Jawatankuasa Program', en: 'Programme Committee' },
  { id: 'perbelanjaan', no: 9, ms: 'Anggaran Perbelanjaan', en: 'Estimated Expenditure' },
  { id: 'impak', no: 10, ms: 'Impak Program', en: 'Programme Impact' },
  { id: 'penutup', no: 11, ms: 'Penutup', en: 'Conclusion' },
];

export const TEMPLATES = [
  {
    id: 'umk-rasmi',
    name: 'Template Rasmi Universiti (UMK)',
    institution: 'UNIVERSITI MALAYSIA KELANTAN',
    faculty: 'Fakulti Keusahawanan dan Perniagaan',
    showRef: true,
    showSignature: true,
    accent: '#1f6f5c',
    note: 'Kertas kerja rasmi: kepala surat, nombor rujukan, ruang tandatangan penyedia dan pengesahan.',
  },
  {
    id: 'kelab-persatuan',
    name: 'Template Kelab / Persatuan Pelajar',
    institution: 'PERSATUAN MAHASISWA',
    faculty: 'Sesi 2026/2027',
    showRef: true,
    showSignature: true,
    accent: '#1d4ed8',
    note: 'Untuk program anjuran kelab atau persatuan: fokus kepada jawatankuasa dan tentatif.',
  },
  {
    id: 'ringkas',
    name: 'Template Ringkas (1–2 Halaman)',
    institution: '',
    faculty: '',
    showRef: false,
    showSignature: false,
    accent: '#334155',
    note: 'Ringkasan program tanpa kepala surat — sesuai untuk lampiran atau permohonan dalaman.',
  },
];

export const CATEGORIES = [
  'Bengkel / Seminar',
  'Kursus / Latihan',
  'Program Motivasi',
  'Pertandingan',
  'Program Kesukarelawanan',
  'Sukan / Rekreasi',
  'Program Keusahawanan',
  'Ceramah / Forum',
];

export const CATEGORY_EN = {
  'Bengkel / Seminar': 'Workshop / Seminar',
  'Kursus / Latihan': 'Course / Training',
  'Program Motivasi': 'Motivation Programme',
  'Pertandingan': 'Competition',
  'Program Kesukarelawanan': 'Volunteering Programme',
  'Sukan / Rekreasi': 'Sports / Recreation',
  'Program Keusahawanan': 'Entrepreneurship Programme',
  'Ceramah / Forum': 'Talk / Forum',
};

const MONTH_MS = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_MS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatDate(dateStr, language = 'ms') {
  if (!dateStr) return null;
  const d = new Date(String(dateStr).length <= 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  const months = language === 'en' ? MONTH_EN : MONTH_MS;
  const days = language === 'en' ? DAY_EN : DAY_MS;
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()} (${days[d.getDay()]})`;
}

export function formatTime(t) {
  if (!t) return null;
  const m = String(t).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return String(t);
  const h = Number(m[1]);
  const suffix = h < 12 ? 'pagi' : h < 15 ? 'tengah hari' : h < 19 ? 'petang' : 'malam';
  return `${m[1]}.${m[2]} ${suffix}`;
}

const money = (v) =>
  v === null || v === undefined || v === '' || Number.isNaN(Number(v))
    ? null
    : 'RM ' + Number(v).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------------------------------------------------------------- missing data
const FIELD_DEFS = [
  { key: 'name', ms: 'Nama program', en: 'Programme name', section: 'tajuk', required: true },
  { key: 'category', ms: 'Kategori program', en: 'Programme category', section: 'latar_belakang', required: true },
  { key: 'organiser', ms: 'Penganjur', en: 'Organiser', section: 'pengenalan', required: true },
  { key: 'date', ms: 'Tarikh program', en: 'Programme date', section: 'tarikh_masa_tempat', required: true },
  { key: 'startTime', ms: 'Masa mula', en: 'Start time', section: 'tarikh_masa_tempat', required: false },
  { key: 'endTime', ms: 'Masa tamat', en: 'End time', section: 'tarikh_masa_tempat', required: false },
  { key: 'venue', ms: 'Tempat program', en: 'Venue', section: 'tarikh_masa_tempat', required: true },
  { key: 'venueCapacity', ms: 'Kapasiti tempat', en: 'Venue capacity', section: 'tarikh_masa_tempat', required: false },
  { key: 'background', ms: 'Latar belakang program', en: 'Programme background', section: 'latar_belakang', required: true },
  { key: 'targetGroup', ms: 'Kumpulan sasaran', en: 'Target group', section: 'kumpulan_sasaran', required: true },
  { key: 'expectedParticipants', ms: 'Jumlah peserta dijangka', en: 'Expected participants', section: 'kumpulan_sasaran', required: true },
  { key: 'objectives', ms: 'Objektif program', en: 'Programme objectives', section: 'objektif', required: true },
  { key: 'budget', ms: 'Anggaran perbelanjaan (jumlah)', en: 'Estimated budget (total)', section: 'perbelanjaan', required: true },
  { key: 'budgetRows', ms: 'Butiran perbelanjaan (item, kuantiti, kos unit)', en: 'Budget line items (item, quantity, unit cost)', section: 'perbelanjaan', required: true },
  { key: 'committeeRows', ms: 'Senarai jawatankuasa (nama dan jawatan)', en: 'Committee list (name and role)', section: 'jawatankuasa', required: true },
  { key: 'activityRows', ms: 'Aktiviti / tentatif (masa dan aktiviti)', en: 'Activities / itinerary (time and activity)', section: 'tentatif', required: true },
];

const has = (v) => v !== null && v !== undefined && String(v).trim() !== '' && !(Array.isArray(v) && v.length === 0);

export function computeMissing(inputs = {}) {
  const missing = [];
  for (const f of FIELD_DEFS) {
    let value = inputs[f.key];
    if (f.key === 'budgetRows') value = (inputs.budgetRows || []).filter((r) => has(r?.item));
    if (f.key === 'committeeRows') value = (inputs.committeeRows || []).filter((r) => has(r?.name));
    if (f.key === 'activityRows') value = (inputs.activityRows || []).filter((r) => has(r?.activity));
    if (!has(value)) missing.push({ key: f.key, label: f.ms, labelEn: f.en, section: f.section, required: f.required });
  }
  const requiredMissing = missing.filter((m) => m.required);
  const total = FIELD_DEFS.filter((f) => f.required).length;
  return {
    missing,
    requiredMissing,
    completeness: Math.round(((total - requiredMissing.length) / total) * 100),
  };
}

const placeholder = (label, language) =>
  language === 'en' ? `[MISSING INFORMATION: ${label}]` : `[MAKLUMAT BELUM LENGKAP: ${label}]`;

// ---------------------------------------------------------------- fact sheet
export function factSheet(inputs = {}, language = 'ms') {
  const ms = language !== 'en';
  const dateText = formatDate(inputs.date, language);
  const timeText = inputs.startTime
    ? `${formatTime(inputs.startTime)}${inputs.endTime ? ` – ${formatTime(inputs.endTime)}` : ''}`
    : null;
  const budgetRows = (inputs.budgetRows || []).filter((r) => has(r?.item));
  const budgetSum = budgetRows.reduce((s, r) => s + (Number(r.qty || 0) * Number(r.unitCost || 0)), 0);
  const committee = (inputs.committeeRows || []).filter((r) => has(r?.name));
  const activities = (inputs.activityRows || []).filter((r) => has(r?.activity));

  const lines = [];
  const L = (k, v) => { if (has(v)) lines.push(`${k}: ${v}`); };

  L(ms ? 'Nama program' : 'Programme name', inputs.name);
  L(ms ? 'Kategori' : 'Category', ms ? inputs.category : (CATEGORY_EN[inputs.category] || inputs.category));
  L(ms ? 'Penganjur' : 'Organiser', inputs.organiser);
  L(ms ? 'Tarikh' : 'Date', dateText);
  L(ms ? 'Masa' : 'Time', timeText);
  L(ms ? 'Tempat' : 'Venue', inputs.venue);
  L(ms ? 'Kapasiti tempat' : 'Venue capacity', inputs.venueCapacity);
  L(ms ? 'Latar belakang yang diberi oleh pengguna' : 'Background supplied by user', inputs.background);
  L(ms ? 'Kumpulan sasaran' : 'Target group', inputs.targetGroup);
  L(ms ? 'Jumlah peserta dijangka' : 'Expected participants', inputs.expectedParticipants);
  L(ms ? 'Objektif yang diberi oleh pengguna' : 'Objectives supplied by user', inputs.objectives);
  L(ms ? 'Jumlah anggaran perbelanjaan' : 'Total estimated budget', money(inputs.budget));
  if (budgetRows.length) {
    lines.push(`${ms ? 'Butiran perbelanjaan' : 'Budget line items'}:`);
    for (const r of budgetRows) {
      const total = Number(r.qty || 0) * Number(r.unitCost || 0);
      lines.push(`  - ${r.item} | ${ms ? 'kuantiti' : 'qty'} ${r.qty ?? '-'} | ${ms ? 'kos unit' : 'unit cost'} ${money(r.unitCost) ?? '-'} | ${ms ? 'jumlah' : 'total'} ${money(total)}`);
    }
    if (has(inputs.budget) && Math.abs(budgetSum - Number(inputs.budget)) > 0.01) {
      lines.push(`  (${ms ? 'Nota: jumlah butiran' : 'Note: line-item total'} ${money(budgetSum)} ${ms ? 'tidak sama dengan jumlah anggaran' : 'differs from stated total'} ${money(inputs.budget)})`);
    }
  }
  if (committee.length) {
    lines.push(`${ms ? 'Jawatankuasa' : 'Committee'}:`);
    for (const c of committee) lines.push(`  - ${c.name} | ${c.role || (ms ? 'jawatan belum dinyatakan' : 'role not stated')}`);
  }
  if (activities.length) {
    lines.push(`${ms ? 'Tentatif / aktiviti' : 'Itinerary / activities'}:`);
    for (const a of activities) lines.push(`  - ${a.time || (ms ? 'masa belum dinyatakan' : 'time not stated')} | ${a.activity}${a.venue ? ` | ${a.venue}` : ''}`);
  }
  if (has(inputs.notes)) L(ms ? 'Nota tambahan' : 'Additional notes', inputs.notes);

  const missing = computeMissing(inputs);
  if (missing.missing.length) {
    lines.push('');
    lines.push(ms ? 'MAKLUMAT YANG TIADA (jangan reka, tandakan sahaja):' : 'MISSING INFORMATION (do not invent, mark only):');
    for (const m of missing.missing) lines.push(`  - ${ms ? m.label : m.labelEn}`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- prompt
function systemPrompt(language) {
  const ms = language !== 'en';
  return ms
    ? `Anda ialah penulis kertas kerja program di universiti Malaysia dengan pengalaman 15 tahun dalam penyediaan dokumen kelulusan program untuk fakulti, HEP dan bendahari.

TUGAS: Hasilkan kertas kerja cadangan program yang lengkap, formal dan sedia untuk semakan, berdasarkan FAKTA yang diberi sahaja.

PERATURAN MUTLAK:
1. JANGAN reka fakta. Sebarang nama, jumlah wang, tarikh, tempat, bilangan peserta, nama jawatankuasa atau aktiviti MESTI datang daripada fakta yang diberi. Jika tiada, tulis pemegang tempat tepat seperti ini: [MAKLUMAT BELUM LENGKAP: <nama medan>].
2. Jangan tambah program lain, penaja, atau kerjasama yang tidak dinyatakan.
3. Bahasa Melayu rasmi pentadbiran universiti. Gaya ayat lengkap, profesional, tidak berbunga dan tidak memuji diri sendiri.
4. Setiap seksyen ditulis dalam format Markdown ringkas (perenggan, senarai, jadual Markdown). Jangan tulis semula tajuk seksyen di dalam kandungan.
5. Untuk jadual (tentatif, jawatankuasa, perbelanjaan) gunakan jadual Markdown standard.
6. Panjang: latar belakang dan pengenalan 1–2 perenggan; objektif sebagai senarai bernombor 3–5 perkara yang boleh diukur; impak merangkumi impak kepada peserta, penganjur dan institusi.
7. Jika jumlah anggaran diberi tetapi butiran tiada, tulis jumlah itu dan tandakan butiran sebagai [MAKLUMAT BELUM LENGKAP: Butiran perbelanjaan (item, kuantiti, kos unit)] — jangan cipta harga.
8. Balas HANYA dengan satu objek JSON yang sah, tanpa teks lain.`
    : `You are a Malaysian university programme-paperwork writer with 15 years of experience preparing programme approval documents for faculties, student affairs and bursary offices.

TASK: Produce a complete, formal, submission-ready programme proposal using ONLY the facts supplied.

ABSOLUTE RULES:
1. NEVER invent facts. Every name, amount, date, venue, headcount, committee member or activity must come from the supplied facts. If absent, write the exact placeholder: [MISSING INFORMATION: <field name>].
2. Do not add co-organisers, sponsors or partners that were not stated.
3. Formal administrative English. Full sentences, professional, no marketing language.
4. Write each section in light Markdown (paragraphs, lists, Markdown tables). Do not repeat the section heading inside the body.
5. Use standard Markdown tables for itinerary, committee and budget.
6. Length: background and introduction 1–2 paragraphs; objectives as a numbered list of 3–5 measurable items; impact must cover participants, organiser and institution.
7. If a total budget is given but line items are not, state the total and mark line items as [MISSING INFORMATION: Budget line items (item, quantity, unit cost)] — never invent prices.
8. Reply with ONE valid JSON object only, no other text.`;
}

function userPrompt(inputs, language) {
  const ms = language !== 'en';
  const schema = SECTIONS.map((s) => `  "${s.id}": "<${ms ? s.ms : s.en}>"`).join(',\n');
  return `${ms ? 'FAKTA PROGRAM' : 'PROGRAMME FACTS'}:
"""
${factSheet(inputs, language)}
"""

${ms ? 'Hasilkan JSON dengan kunci berikut (semua wajib ada, susunan tidak penting):' : 'Produce JSON with these keys (all required):'}
{
${schema}
}

${ms ? 'Nota: "tajuk" hanya tajuk program (satu baris). "tarikh_masa_tempat" mesti ada jadual ringkas Tarikh/Masa/Tempat. "perbelanjaan" mesti ada jadual dan jumlah keseluruhan.' : 'Note: "tajuk" is the programme title only (one line). "tarikh_masa_tempat" must include a small Date/Time/Venue table. "perbelanjaan" must include a table plus the overall total.'}`;
}

// ---------------------------------------------------------------- normalise
export function normaliseSections(rawObj, inputs, language) {
  const ms = language !== 'en';
  const obj = rawObj || {};
  return SECTIONS.map((s) => {
    let body = obj[s.id];
    if (Array.isArray(body)) body = body.join('\n');
    if (body && typeof body === 'object') body = body.text || JSON.stringify(body);
    const heading = ms ? s.ms : s.en;
    let text = has(body) ? String(body).trim() : placeholder(heading, language);
    if (!has(body)) text = `${placeholder(heading, language)}`;
    return { id: s.id, no: s.no, title: heading, body: text };
  });
}

// ---------------------------------------------------------------- deterministic fallback
// Used when no API key is configured: drafts from user facts only, no invented content.
export function fallbackSections(inputs, language) {
  const ms = language !== 'en';
  const t = (msText, enText) => (ms ? msText : enText);
  const dateText = formatDate(inputs.date, language);
  const timeText = inputs.startTime
    ? `${formatTime(inputs.startTime)}${inputs.endTime ? ` – ${formatTime(inputs.endTime)}` : ''}`
    : null;
  const budgetRows = (inputs.budgetRows || []).filter((r) => has(r?.item));
  const committee = (inputs.committeeRows || []).filter((r) => has(r?.name));
  const activities = (inputs.activityRows || []).filter((r) => has(r?.activity));
  const obj = (v) => (has(v) ? String(v).trim() : null);

  const sections = {
    tajuk: obj(inputs.name) || placeholder(t('Nama program', 'Programme name'), language),
    latar_belakang: [
      obj(inputs.background) || placeholder(t('Latar belakang program', 'Programme background'), language),
      '',
      t(
        `Program ini dikategorikan sebagai **${inputs.category || placeholder('Kategori program', language)}** dan dianjurkan oleh ${inputs.organiser || placeholder('Penganjur', language)}.`,
        `The programme is categorised as **${inputs.category || placeholder('Programme category', language)}** and organised by ${inputs.organiser || placeholder('Organiser', language)}.`,
      ),
    ].join('\n'),
    pengenalan: t(
      `Kertas kerja ini dikemukakan bagi mendapatkan pertimbangan dan kelulusan pihak berkuasa universiti untuk menganjurkan program yang dinyatakan di bawah. Maklumat dalam kertas kerja ini adalah berdasarkan maklumat yang dikemukakan oleh penganjur.`,
      `This paper is submitted for the consideration and approval of the university authority to run the programme described below. All information is based on the details supplied by the organiser.`,
    ),
    objektif: obj(inputs.objectives) || placeholder(t('Objektif program', 'Programme objectives'), language),
    tarikh_masa_tempat: [
      '| Butiran | Maklumat |',
      '| --- | --- |',
      `| ${t('Tarikh', 'Date')} | ${dateText || placeholder(t('Tarikh program', 'Programme date'), language)} |`,
      `| ${t('Masa', 'Time')} | ${timeText || placeholder(t('Masa program', 'Programme time'), language)} |`,
      `| ${t('Tempat', 'Venue')} | ${inputs.venue || placeholder(t('Tempat program', 'Venue'), language)} |`,
      `| ${t('Kapasiti', 'Capacity')} | ${inputs.venueCapacity || placeholder(t('Kapasiti tempat', 'Venue capacity'), language)} |`,
    ].join('\n'),
    kumpulan_sasaran: t(
      `Kumpulan sasaran program ialah **${inputs.targetGroup || placeholder('Kumpulan sasaran', language)}** dengan bilangan peserta dijangka seramai **${inputs.expectedParticipants || placeholder('Jumlah peserta dijangka', language)}** orang.`,
      `The target group is **${inputs.targetGroup || placeholder('Target group', language)}** with an expected **${inputs.expectedParticipants || placeholder('Expected participants', language)}** participants.`,
    ),
    tentatif: activities.length
      ? ['| ' + t('Masa', 'Time') + ' | ' + t('Aktiviti', 'Activity') + ' |', '| --- | --- |',
         ...activities.map((a) => `| ${a.time || '-'} | ${a.activity} |`)].join('\n')
      : placeholder(t('Aktiviti / tentatif (masa dan aktiviti)', 'Activities / itinerary'), language),
    jawatankuasa: committee.length
      ? ['| ' + t('Nama', 'Name') + ' | ' + t('Jawatan', 'Role') + ' |', '| --- | --- |',
         ...committee.map((c) => `| ${c.name} | ${c.role || '-'} |`)].join('\n')
      : placeholder(t('Senarai jawatankuasa', 'Committee list'), language),
    perbelanjaan: budgetRows.length
      ? [
          '| ' + t('Item', 'Item') + ' | ' + t('Kuantiti', 'Qty') + ' | ' + t('Kos Unit (RM)', 'Unit Cost (RM)') + ' | ' + t('Jumlah (RM)', 'Total (RM)') + ' |',
          '| --- | --- | --- | --- |',
          ...budgetRows.map((r) => `| ${r.item} | ${r.qty || '-'} | ${Number(r.unitCost || 0).toFixed(2)} | ${(Number(r.qty || 0) * Number(r.unitCost || 0)).toFixed(2)} |`),
          `| **${t('Jumlah Keseluruhan', 'Grand Total')}** | | | **${budgetRows.reduce((s, r) => s + Number(r.qty || 0) * Number(r.unitCost || 0), 0).toFixed(2)}** |`,
        ].join('\n')
      : t(
          `Jumlah anggaran perbelanjaan: ${money(inputs.budget) || placeholder('Anggaran perbelanjaan (jumlah)', language)}.`,
          `Total estimated expenditure: ${money(inputs.budget) || placeholder('Estimated budget (total)', language)}.`,
        ) + '\n\n' + placeholder(t('Butiran perbelanjaan (item, kuantiti, kos unit)', 'Budget line items (item, quantity, unit cost)'), language),
    impak: placeholder(t('Impak program', 'Programme impact'), language),
    penutup: t(
      'Kertas kerja ini dikemukakan untuk pertimbangan dan kelulusan pihak berkuasa universiti. Segala kerjasama dan sokongan amatlah dihargai.',
      'This paper is submitted for the consideration and approval of the university authority. All cooperation and support are greatly appreciated.',
    ),
  };

  return SECTIONS.map((s) => ({ id: s.id, no: s.no, title: ms ? s.ms : s.en, body: sections[s.id] }));
}

// ---------------------------------------------------------------- main entry
export async function generateDocument(inputs, { language = 'ms', templateId = 'umk-rasmi', useLLM = true, log = () => {} } = {}) {
  const missing = computeMissing(inputs);
  const started = Date.now();

  if (!useLLM || !llmAvailable()) {
    return {
      sections: fallbackSections(inputs, language),
      missing: missing.missing,
      completeness: missing.completeness,
      model: 'template-fallback',
      fallback: true,
      reason: llmAvailable() ? 'LLM dilumpuhkan oleh pengguna' : 'TIADA_KUNCI_API',
      usage: { prompt_tokens: null, completion_tokens: null },
      durationMs: Date.now() - started,
    };
  }

  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await chatJSON({
        system: systemPrompt(language),
        user: userPrompt(inputs, language),
        temperature: 0.35,
        maxTokens: 4096,
      });
      const parsed = parseJsonLoose(res.content);
      if (!parsed) throw new Error('JSON tidak dapat dibaca daripada respons LLM.');
      const sections = normaliseSections(parsed, inputs, language);
      log({ ok: true, model: res.model, durationMs: res.durationMs, usage: res.usage });
      return {
        sections,
        missing: missing.missing,
        completeness: missing.completeness,
        model: res.model || llmConfig.model,
        fallback: false,
        usage: res.usage,
        durationMs: Date.now() - started,
      };
    } catch (err) {
      lastErr = err;
      log({ ok: false, error: String(err.message || err).slice(0, 500), model: llmConfig.model, durationMs: Date.now() - started, usage: {} });
      if (err.code === 'NO_KEY') break;
    }
  }

  return {
    sections: fallbackSections(inputs, language),
    missing: missing.missing,
    completeness: missing.completeness,
    model: 'template-fallback',
    fallback: true,
    reason: String(lastErr?.message || lastErr || 'RALAT_LLM'),
    usage: { prompt_tokens: null, completion_tokens: null },
    durationMs: Date.now() - started,
  };
}
