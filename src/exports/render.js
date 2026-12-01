// SmartPulse - document HTML renderer (used for on-screen preview, PDF export and print)
import { markdownToHtml, parseBlocks } from '../../public/js/markdown.js';
import { TEMPLATES, formatDate, formatTime } from '../generator.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function templateOf(id) {
  return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
}

export function documentMeta(doc) {
  const inputs = typeof doc.inputs_json === 'string' ? JSON.parse(doc.inputs_json) : doc.inputs || {};
  const sections = typeof doc.content_json === 'string' ? JSON.parse(doc.content_json) : doc.content || [];
  const tpl = templateOf(doc.template_id || inputs.templateId);
  return { inputs, sections, tpl };
}

export function renderDocumentHtml(doc, { forPrint = false } = {}) {
  const { inputs, sections, tpl } = documentMeta(doc);
  const lang = doc.language || 'ms';
  const ms = lang !== 'en';
  const dateText = formatDate(inputs.date, lang);
  const timeText = inputs.startTime ? `${formatTime(inputs.startTime)}${inputs.endTime ? ' – ' + formatTime(inputs.endTime) : ''}` : null;

  const letterhead = tpl.institution
    ? `<header class="letterhead">
        <div class="lh-inst">${esc(tpl.institution)}</div>
        ${tpl.faculty ? `<div class="lh-fac">${esc(tpl.faculty)}</div>` : ''}
        <div class="lh-rule"></div>
      </header>`
    : '';

  const refLine = tpl.showRef
    ? `<table class="refblock">
        <tr><td><strong>${ms ? 'Rujukan Kami' : 'Our Ref.'}</strong>: ${esc(inputs.refNo || '________________')}</td>
        <td class="right"><strong>${ms ? 'Tarikh' : 'Date'}</strong>: ${esc(inputs.docDate || formatDate(new Date().toISOString().slice(0, 10), lang) || '')}</td></tr>
      </table>`
    : '';

  const metaRows = [
    [ms ? 'Penganjur' : 'Organiser', inputs.organiser],
    [ms ? 'Tarikh' : 'Date', dateText],
    [ms ? 'Masa' : 'Time', timeText],
    [ms ? 'Tempat' : 'Venue', inputs.venue],
    [ms ? 'Kumpulan sasaran' : 'Target group', inputs.targetGroup],
    [ms ? 'Peserta dijangka' : 'Expected participants', inputs.expectedParticipants],
    [ms ? 'Anggaran bajet' : 'Estimated budget', inputs.budget ? 'RM ' + Number(inputs.budget).toFixed(2) : null],
  ].filter(([, v]) => v);

  const metaTable = `<table class="meta">${metaRows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;

  const body = sections.map((s) => {
    const title = ms ? s.title : s.title;
    const html = markdownToHtml(s.body).replace(
      /\[(?:MAKLUMAT BELUM LENGKAP|MISSING INFORMATION):[^\]]*\]/g,
      (m) => `<mark class="ph">${m}</mark>`,
    );
    return `<section class="sec">
      <h2>${esc(s.no)}. ${esc(title)}</h2>
      <div class="sec-body">${html}</div>
    </section>`;
  }).join('\n');

  const signature = tpl.showSignature
    ? `<div class="sign">
        <div class="sign-col">
          <div class="sign-label">${ms ? 'Disediakan oleh:' : 'Prepared by:'}</div>
          <div class="sign-line"></div>
          <div class="sign-name">${esc(inputs.preparedBy || '________________')}</div>
          <div class="sign-role">${esc(inputs.preparedRole || (ms ? 'Setiausaha Program' : 'Programme Secretary'))}</div>
        </div>
        <div class="sign-col">
          <div class="sign-label">${ms ? 'Disahkan oleh:' : 'Approved by:'}</div>
          <div class="sign-line"></div>
          <div class="sign-name">${esc(inputs.approvedBy || '________________')}</div>
          <div class="sign-role">${esc(inputs.approvedRole || (ms ? 'Penyelaras Program / Ketua Jabatan' : 'Programme Coordinator / Head of Department'))}</div>
        </div>
      </div>`
    : '';

  const footer = `<footer class="doc-foot">SmartPulse · ${esc(inputs.refNo || doc.id.slice(-8).toUpperCase())} · ${esc(inputs.name || doc.title)}</footer>`;

  return `<!doctype html>
<html lang="${ms ? 'ms' : 'en'}">
<head>
<meta charset="utf-8">
<title>${esc(inputs.name || doc.title)}</title>
<style>
  :root { --accent: ${tpl.accent || '#1f6f5c'}; }
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", Georgia, serif; color: #111; margin: 0; padding: ${forPrint ? '0' : '28px'}; font-size: ${forPrint ? '11.5pt' : '15px'}; line-height: 1.55; }
  .page { max-width: ${forPrint ? 'none' : '780px'}; margin: 0 auto; }
  .letterhead { text-align: center; margin-bottom: 14px; }
  .lh-inst { font-size: 1.28em; font-weight: 700; letter-spacing: .06em; }
  .lh-fac { font-size: .95em; color: #333; margin-top: 2px; }
  .lh-rule { height: 3px; background: var(--accent); margin-top: 10px; }
  .refblock { width: 100%; font-size: .88em; margin: 12px 0 20px; border-collapse: collapse; }
  .refblock .right { text-align: right; }
  h1.doc-title { font-size: 1.15em; text-align: center; text-transform: uppercase; letter-spacing: .04em; margin: 22px 0 4px; }
  .doc-sub { text-align: center; font-size: 1.05em; font-weight: 700; margin: 0 0 18px; }
  table.meta { width: 100%; border-collapse: collapse; margin: 0 0 22px; font-size: .92em; }
  table.meta th, table.meta td { border: 1px solid #bbb; padding: 6px 9px; text-align: left; vertical-align: top; }
  table.meta th { width: 34%; background: #f2f4f3; font-weight: 600; }
  section.sec { margin: 0 0 18px; break-inside: auto; }
  section.sec h2 { font-size: 1.02em; color: #111; border-bottom: 1px solid #d8dcd9; padding-bottom: 4px; margin: 20px 0 8px; }
  .sec-body p { margin: 0 0 9px; text-align: justify; }
  .sec-body ul, .sec-body ol { margin: 0 0 10px 20px; padding: 0; }
  .sec-body li { margin-bottom: 3px; }
  .sec-body table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: .92em; break-inside: avoid; }
  .sec-body th, .sec-body td { border: 1px solid #bbb; padding: 5px 8px; text-align: left; vertical-align: top; }
  .sec-body th { background: #f2f4f3; }
  .sec-body blockquote { margin: 0 0 10px; padding: 6px 12px; border-left: 3px solid var(--accent); background: #f7f8f7; }
  mark.ph { background: #fdf0d8; color: #7c4a09; padding: 0 3px; border-radius: 3px; font-weight: 600; }
  hr { border: 0; border-top: 1px solid #ddd; margin: 14px 0; }
  .sign { display: flex; gap: 40px; margin-top: 40px; break-inside: avoid; }
  .sign-col { flex: 1; font-size: .9em; }
  .sign-label { margin-bottom: 34px; }
  .sign-line { border-top: 1px solid #111; margin-bottom: 5px; }
  .sign-name { font-weight: 700; }
  .sign-role { color: #444; }
  ${forPrint ? '.doc-foot { position: fixed; bottom: -6mm; left: 0; right: 0; font-size: 7.5pt; color: #777; text-align: center; border-top: 1px solid #ddd; padding-top: 2mm; }' : '.doc-foot { margin-top: 30px; font-size: .75em; color: #888; text-align: center; border-top: 1px solid #ddd; padding-top: 8px; }'}
  @page { size: A4; margin: 20mm 18mm 22mm; }
</style>
</head>
<body>
  <div class="page">
    ${letterhead}
    ${refLine}
    <h1 class="doc-title">${ms ? 'Kertas Kerja Cadangan Program' : 'Programme Proposal Paper'}</h1>
    <div class="doc-sub">${esc(inputs.name || sections[0]?.body?.replace(/[*#]/g, '') || doc.title)}</div>
    ${metaTable}
    ${body}
    ${signature}
    ${forPrint ? footer : ''}
  </div>
  ${forPrint ? '' : footer}
</body>
</html>`;
}
