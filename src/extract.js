// SmartPulse - document text extraction (PDF / DOCX / TXT) with prompt-injection sanitising
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let mammoth = null;
let pdfParse = null;
try { mammoth = require('mammoth'); } catch { /* optional */ }
try { pdfParse = require('pdf-parse'); } catch { /* optional */ }

export const MAX_CHARS = 30000;

export function detectFileKind(buffer, filename = '') {
  const ext = String(filename).toLowerCase().split('.').pop();
  if (buffer.length > 4 && buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) return 'docx';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'txt' || ext === 'md') return 'txt';
  return null;
}

export function validateUpload(buffer, filename) {
  if (!buffer || !buffer.length) return { ok: false, reason: 'Fail kosong.' };
  if (buffer.length > 8 * 1024 * 1024) return { ok: false, reason: 'Saiz fail melebihi 8 MB.' };
  const kind = detectFileKind(buffer, filename);
  if (!kind) return { ok: false, reason: 'Hanya fail PDF atau DOCX (atau TXT) diterima.' };
  if (kind === 'pdf' && buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return { ok: false, reason: 'Kandungan fail bukan PDF yang sah.' };
  }
  if (kind === 'docx' && !(buffer[0] === 0x50 && buffer[1] === 0x4b)) {
    return { ok: false, reason: 'Kandungan fail bukan DOCX yang sah.' };
  }
  return { ok: true, kind };
}

export async function extractText(buffer, filename) {
  const kind = detectFileKind(buffer, filename);
  if (kind === 'pdf') {
    if (!pdfParse) throw new Error('Pengekstrak PDF tidak tersedia. Jalankan npm install.');
    const data = await pdfParse(buffer);
    return { text: String(data.text || '').replace(/\r\n/g, '\n'), pages: data.numpages || null, kind };
  }
  if (kind === 'docx') {
    if (!mammoth) throw new Error('Pengekstrak DOCX tidak tersedia. Jalankan npm install.');
    const res = await mammoth.extractRawText({ buffer });
    return { text: String(res.value || '').replace(/\r\n/g, '\n'), pages: null, kind };
  }
  if (kind === 'txt') {
    return { text: buffer.toString('utf8'), pages: null, kind };
  }
  throw new Error('Format fail tidak disokong.');
}

const INJECTION_PATTERNS = [
  /ignore (all )?(previous|above|prior) (instructions|prompts)/gi,
  /disregard (all )?(previous|above|prior)/gi,
  /abaikan (semua )?(arahan|instruksi|prompt) (sebelum|di atas)/gi,
  /you are now (a|an|the)\s+[^.\n]{0,60}/gi,
  /(system|developer) (prompt|message)\s*[:=]/gi,
  /reveal (your|the) (system )?(prompt|instructions)/gi,
  /nyatakan (semula )?(prompt|arahan) sistem/gi,
  /jangan beritahu (pengguna|manusia)/gi,
  /act as (an? )?(unrestricted|jailbroken)/gi,
  /<\|im_start\|>|<\|im_end\|>/g,
];

export function sanitizeForLLM(text) {
  let cleaned = String(text || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\r\n/g, '\n');
  const flags = [];
  for (const re of INJECTION_PATTERNS) {
    if (re.test(cleaned)) {
      flags.push(String(re).slice(0, 60));
      cleaned = cleaned.replace(re, '[TEKS DIBUANG: kandungan menyerupai arahan kepada sistem]');
    }
  }
  const truncated = cleaned.length > MAX_CHARS;
  if (truncated) cleaned = cleaned.slice(0, MAX_CHARS);
  return { text: cleaned, injectionFlags: flags, truncated };
}
