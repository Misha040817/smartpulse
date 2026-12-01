// SmartPulse - app shell, routing and dashboard
import { api } from './api.js';
import { state } from './store.js';
import { toast, esc, num, dt, dOnly, pct, riskBadge } from './ui.js';

const VIEWS = {
  dashboard: { title: 'Overview', mod: () => import('./views/dashboard.js') },
  generate: { title: 'AI Paperwork Generator', mod: () => import('./views/generate.js') },
  forecast: { title: 'AI Forecasting', mod: () => import('./views/forecast.js') },
  audit: { title: 'AI Paperwork Audit', mod: () => import('./views/audit.js') },
  programmes: { title: 'Programme Management', mod: () => import('./views/programmes.js') },
  documents: { title: 'Document History', mod: () => import('./views/documents.js') },
  document: { title: 'Editor Kertas Kerja', mod: () => import('./views/document.js') },
  reports: { title: 'Reports', mod: () => import('./views/reports.js') },
  settings: { title: 'Settings', mod: () => import('./views/settings.js') },
  history: { title: 'Data Sejarah', mod: () => import('./views/history.js') },
};

const THEME_KEY = 'smartpulse.theme';
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
}
function initTheme() {
  let theme = 'light';
  try { theme = localStorage.getItem(THEME_KEY) || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch { /* ignore */ }
  applyTheme(theme);
}

export function navigate(hash) { location.hash = hash; }

function parseHash() {
  const raw = (location.hash || '#/dashboard').replace(/^#\/?/, '');
  const [route, ...rest] = raw.split('/');
  let name = route;
  if (route === 'documents' && rest.length) name = 'document';
  else if (route === 'doc') name = 'document';
  if (!VIEWS[name]) name = 'dashboard';
  return { name, params: rest, raw };
}

let current = 0;

async function renderRoute() {
  window.onbeforeunload = null;
  const { name, params } = parseHash();
  const view = document.getElementById('view');
  const mod = VIEWS[name];
  document.getElementById('crumb').textContent = mod.title;
  document.querySelectorAll('#nav a').forEach((a) => {
    const r = a.dataset.route;
    a.classList.toggle('active', r === name || (name === 'document' && r === 'documents'));
  });
  document.getElementById('sidebar').classList.remove('open');

  const token = ++current;
  view.innerHTML = `<div class="skeleton" style="height:180px;margin-bottom:16px"></div><div class="skeleton" style="height:320px"></div>`;
  try {
    const m = await mod.mod();
    if (token !== current) return;
    view.innerHTML = '';
    await m.render(view, { params, state, navigate });
  } catch (err) {
    if (token !== current) return;
    view.innerHTML = `<div class="alert danger"><span class="ic">!</span><div><strong>Ralat memuatkan halaman.</strong><br>${esc(err.message)}</div></div>`;
  }
}

async function refreshStatus() {
  try {
    const h = await api.get('/api/health');
    state.health = h;
    const chipAi = document.getElementById('chip-ai');
    const chipPdf = document.getElementById('chip-pdf');
    chipAi.textContent = h.llm.available ? `AI: ${h.llm.model}` : 'AI: mod templat';
    chipAi.className = 'chip ' + (h.llm.available ? 'ok' : 'warn');
    chipPdf.textContent = h.pdf.available ? 'PDF: sedia' : 'PDF: tiada pelayar';
    chipPdf.className = 'chip ' + (h.pdf.available ? 'ok' : 'warn');
    const llmLine = document.getElementById('sb-llm');
    llmLine.textContent = h.llm.available ? '● AI bersambung' : '● AI tidak dikonfigurasi';
    llmLine.className = 'status-line ' + (h.llm.available ? 'on' : 'off');
    document.getElementById('sb-records').textContent = `${h.records} rekod sejarah · ${h.documents} dokumen`;
  } catch {
    document.getElementById('chip-ai').textContent = 'AI: tiada sambungan';
    document.getElementById('chip-ai').className = 'chip warn';
  }
}

async function boot() {
  initTheme();
  document.getElementById('theme-btn').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });
  document.getElementById('menu-btn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });
  window.addEventListener('hashchange', renderRoute);
  try {
    state.meta = await api.get('/api/meta');
  } catch (err) {
    toast('Tidak dapat menghubungi pelayan: ' + err.message, 'err', 8000);
  }
  await refreshStatus().catch(() => {});
  await renderRoute();
  setInterval(refreshStatus, 60000);
}

document.addEventListener('DOMContentLoaded', boot);
