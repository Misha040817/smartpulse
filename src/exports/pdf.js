// SmartPulse - PDF export via headless Chrome/Edge print-to-pdf
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function findBrowser() {
  for (const c of CANDIDATES) {
    try {
      if (fs.existsSync(c)) return c;
    } catch { /* ignore */ }
  }
  return null;
}

export async function renderPdf(html, outPathIn, { timeoutMs = 45000 } = {}) {
  const browser = findBrowser();
  if (!browser) throw new Error('Pelayar Chrome/Edge tidak ditemui untuk eksport PDF.');
  // Chrome resolves --print-to-pdf relative to its own cwd, so always pass an absolute path.
  const outPath = path.resolve(outPathIn);

  const tmpHtml = outPath.replace(/\.pdf$/i, '.src.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try { fs.rmSync(outPath, { force: true }); } catch { /* ignore */ }
  // Unique profile per render: Chrome refuses to start when another instance still holds
  // the singleton lock on a shared profile, which silently produced an empty PDF.
  const userDataDir = path.join(os.tmpdir(), `smartpulse-chrome-${crypto.randomUUID()}`);

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--no-pdf-header-footer',
    '--run-all-compositor-stages-before-draw',
    '--virtual-time-budget=4000',
    `--user-data-dir=${userDataDir}`,
    `--print-to-pdf=${outPath}`,
    pathToFileURL(tmpHtml).href,
  ];

  try {
    await new Promise((resolve, reject) => {
      const child = spawn(browser, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Eksport PDF melebihi masa.'));
      }, timeoutMs);
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      child.on('error', (err) => { clearTimeout(timer); reject(err); });
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`Chrome keluar dengan kod ${code}: ${stderr.slice(0, 300)}`));
      });
    });
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 1000) {
      throw new Error('PDF tidak dijana (fail kosong).');
    }
    return { path: outPath, bytes: fs.statSync(outPath).size };
  } finally {
    try { fs.rmSync(tmpHtml, { force: true }); } catch { /* ignore */ }
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 120 }); } catch { /* ignore */ }
  }
}
