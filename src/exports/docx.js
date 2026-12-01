// SmartPulse - DOCX writer (pure OOXML + hand-rolled ZIP, no external libraries)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseBlocks } from '../../public/js/markdown.js';
import { templateOf, documentMeta } from './render.js';
import { formatDate, formatTime } from '../generator.js';

// ---------------------------------------------------------------- ZIP
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, comp);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(dosTime, 12);
    cd.writeUInt16LE(dosDate, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);

    offset += local.length + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}

// ---------------------------------------------------------------- OOXML helpers
const xesc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function runs(text, { bold = false, size = null, color = null } = {}) {
  const parts = [];
  const re = /(\*\*([^*]+)\*\*|\*([^*\n]+)\*)/g;
  let last = 0;
  let m;
  const push = (t, b, i) => {
    if (!t) return;
    const rPr = [
      b || bold ? '<w:b/>' : '',
      i ? '<w:i/>' : '',
      size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : '',
      color ? `<w:color w:val="${color}"/>` : '',
    ].join('');
    parts.push(`<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${xesc(t)}</w:t></w:r>`);
  };
  while ((m = re.exec(text))) {
    if (m.index > last) push(text.slice(last, m.index), false, false);
    if (m[2] !== undefined) push(m[2], true, false);
    else if (m[3] !== undefined) push(m[3], false, true);
    last = re.lastIndex;
  }
  if (last < text.length) push(text.slice(last), false, false);
  if (!parts.length) push(text, false, false);
  return parts.join('');
}

const para = (content, { style = null, align = null, spaceAfter = 120, border = false, keepNext = false } = {}) =>
  `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${
    align ? `<w:jc w:val="${align}"/>` : ''
  }${border ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="C8CFCB"/></w:pBdr>' : ''}${
    keepNext ? '<w:keepNext/>' : ''
  }<w:spacing w:before="120" w:after="${spaceAfter}"/></w:pPr>${content}</w:p>`;

function table(rows, { header = true, widths = null } = {}) {
  const cols = Math.max(...rows.map((r) => r.length));
  const total = 9070; // A4 usable width in twips (approx 16cm)
  const w = widths || Array.from({ length: cols }, () => Math.floor(total / cols));
  const cell = (text, isHead, i) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w[i] || Math.floor(total / cols)}" w:type="dxa"/>${
      isHead ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2F0"/>' : ''
    }</w:tcPr>${para(runs(text, { bold: isHead, size: 20 }), { spaceAfter: 40 })}</w:tc>`;
  const trs = rows.map((r, ri) => {
    const isHead = header && ri === 0;
    const cells = Array.from({ length: cols }, (_, ci) => cell(r[ci] ?? '', isHead, ci)).join('');
    return `<w:tr>${isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>
      <w:top w:val="single" w:sz="4" w:color="B9C2BD"/><w:left w:val="single" w:sz="4" w:color="B9C2BD"/>
      <w:bottom w:val="single" w:sz="4" w:color="B9C2BD"/><w:right w:val="single" w:sz="4" w:color="B9C2BD"/>
      <w:insideH w:val="single" w:sz="4" w:color="D6DDD9"/><w:insideV w:val="single" w:sz="4" w:color="D6DDD9"/>
    </w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${
    w.map((x) => `<w:gridCol w:w="${x}"/>`).join('')
  }</w:tblGrid>${trs}</w:tbl><w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`;
}

function blocksToXml(markdown) {
  const emph = (t) => String(t ?? '').replace(/\[(?:MAKLUMAT BELUM LENGKAP|MISSING INFORMATION):[^\]]*\]/g, '**$&**');
  return parseBlocks(markdown).map((b) => {
    switch (b.type) {
      case 'heading': return para(runs(emph(b.text), { bold: true, size: 22 }), { spaceAfter: 80, keepNext: true });
      case 'para': return para(runs(emph(b.text)), { align: 'both' });
      case 'quote': return para(runs(emph(b.text), { color: '444444' }), { spaceAfter: 100 });
      case 'list':
        return b.items.map((it) => `<w:p><w:pPr><w:ind w:left="360" w:hanging="240"/><w:spacing w:after="40"/></w:pPr>${
          runs((b.ordered ? '• ' : '• ') + emph(it))
        }</w:p>`).join('');
      case 'table': return table([b.head, ...b.rows].map((r) => r.map(emph)));
      case 'hr': return para('', { border: true, spaceAfter: 100 });
      default: return '';
    }
  }).join('\n');
}

// ---------------------------------------------------------------- document
export function buildDocx(doc) {
  const { inputs, sections, tpl } = documentMeta(doc);
  const lang = doc.language || 'ms';
  const ms = lang !== 'en';
  const dateText = formatDate(inputs.date, lang);
  const timeText = inputs.startTime
    ? `${formatTime(inputs.startTime)}${inputs.endTime ? ' – ' + formatTime(inputs.endTime) : ''}`
    : null;

  const parts = [];
  if (tpl.institution) {
    parts.push(para(runs(tpl.institution, { bold: true, size: 30 }), { align: 'center', spaceAfter: 40 }));
    if (tpl.faculty) parts.push(para(runs(tpl.faculty, { size: 22 }), { align: 'center', spaceAfter: 40 }));
    parts.push(para('', { border: true, spaceAfter: 120 }));
  }
  if (tpl.showRef) {
    parts.push(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="5000"/><w:gridCol w:w="5000"/></w:tblGrid><w:tr>
      <w:tc>${para(runs(`${ms ? 'Rujukan Kami' : 'Our Ref.'}: ${inputs.refNo || '________________'}`, { size: 20 }), { spaceAfter: 40 })}</w:tc>
      <w:tc>${para(runs(`${ms ? 'Tarikh' : 'Date'}: ${formatDate(new Date().toISOString().slice(0, 10), lang)}`, { size: 20 }), { align: 'right', spaceAfter: 40 })}</w:tc>
      </w:tr></w:tbl><w:p/>`);
  }

  parts.push(para(runs(ms ? 'KERTAS KERJA CADANGAN PROGRAM' : 'PROGRAMME PROPOSAL PAPER', { bold: true, size: 26 }), { align: 'center', spaceAfter: 60 }));
  parts.push(para(runs(inputs.name || doc.title, { bold: true, size: 24, color: '1F6F5C' }), { align: 'center', spaceAfter: 200 }));

  const metaRows = [
    [ms ? 'Penganjur' : 'Organiser', inputs.organiser],
    [ms ? 'Tarikh' : 'Date', dateText],
    [ms ? 'Masa' : 'Time', timeText],
    [ms ? 'Tempat' : 'Venue', inputs.venue],
    [ms ? 'Kumpulan sasaran' : 'Target group', inputs.targetGroup],
    [ms ? 'Peserta dijangka' : 'Expected participants', inputs.expectedParticipants],
    [ms ? 'Anggaran bajet' : 'Estimated budget', inputs.budget ? `RM ${Number(inputs.budget).toFixed(2)}` : null],
  ].filter(([, v]) => v);
  if (metaRows.length) parts.push(table(metaRows, { header: false, widths: [3000, 6070] }));

  for (const s of sections) {
    parts.push(para(runs(`${s.no}. ${s.title}`, { bold: true, size: 24 }), { spaceAfter: 60, keepNext: true, border: true }));
    parts.push(blocksToXml(s.body));
  }

  if (tpl.showSignature) {
    parts.push('<w:p><w:pPr><w:spacing w:before="480" w:after="0"/></w:pPr></w:p>');
    parts.push(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="5000"/><w:gridCol w:w="5000"/></w:tblGrid><w:tr>
      <w:tc>${para(runs(ms ? 'Disediakan oleh:' : 'Prepared by:', { size: 20 }), { spaceAfter: 480 })}
        ${para('', { border: true, spaceAfter: 60 })}
        ${para(runs(inputs.preparedBy || '________________', { bold: true, size: 20 }), { spaceAfter: 20 })}
        ${para(runs(inputs.preparedRole || (ms ? 'Setiausaha Program' : 'Programme Secretary'), { size: 18, color: '555555' }), { spaceAfter: 40 })}</w:tc>
      <w:tc>${para(runs(ms ? 'Disahkan oleh:' : 'Approved by:', { size: 20 }), { spaceAfter: 480 })}
        ${para('', { border: true, spaceAfter: 60 })}
        ${para(runs(inputs.approvedBy || '________________', { bold: true, size: 20 }), { spaceAfter: 20 })}
        ${para(runs(inputs.approvedRole || (ms ? 'Penyelaras Program' : 'Programme Coordinator'), { size: 18, color: '555555' }), { spaceAfter: 40 })}</w:tc>
      </w:tr></w:tbl>`);
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
${parts.join('\n')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1134" w:bottom="1418" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>
</w:body></w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>
  <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
  <w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:qFormat/></w:style>
  <w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>
    <w:top w:val="single" w:sz="4" w:color="B9C2BD"/><w:left w:val="single" w:sz="4" w:color="B9C2BD"/>
    <w:bottom w:val="single" w:sz="4" w:color="B9C2BD"/><w:right w:val="single" w:sz="4" w:color="B9C2BD"/>
    <w:insideH w:val="single" w:sz="4" w:color="D6DDD9"/><w:insideV w:val="single" w:sz="4" w:color="D6DDD9"/>
  </w:tblBorders></w:tblPr></w:style>
</w:styles>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xesc(inputs.name || doc.title)}</dc:title>
  <dc:creator>SmartPulse</dc:creator>
  <cp:lastModifiedBy>SmartPulse</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:modified>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>SmartPulse</Application></Properties>`;

  return zip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml },
    { name: 'word/_rels/document.xml.rels', data: docRels },
    { name: 'docProps/core.xml', data: coreXml },
    { name: 'docProps/app.xml', data: appXml },
  ]);
}

export function writeDocx(doc, outPath) {
  const buf = buildDocx(doc);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
  return { path: outPath, bytes: buf.length };
}
