// SmartPulse - shared UI helpers
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('en-MY'));
export const rm = (v) =>
  v === null || v === undefined || v === '' || Number.isNaN(Number(v))
    ? '—'
    : 'RM ' + Number(v).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (v, d = 0) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : (Number(v) * 100).toFixed(d) + '%');
export const dt = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
};
export const dOnly = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('ms-MY', { day: '2-digit', month: 'short', year: 'numeric' });
};

export function toast(message, kind = 'ok', ms = 4200) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (kind === 'err' ? ' err' : kind === 'warn' ? ' warn' : '');
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); }, ms);
}

let modalCloser = null;
export function openModal({ title, body, footer, wide = false, onMount }) {
  closeModal();
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="overlay" id="overlay">
      <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
        <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" id="modal-x" style="margin-left:auto">✕</button></div>
        <div class="modal-body">${body}</div>
        ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
      </div>
    </div>`;
  const overlay = root.querySelector('#overlay');
  const close = () => closeModal();
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  root.querySelector('#modal-x').addEventListener('click', close);
  document.addEventListener('keydown', escClose);
  modalCloser = () => {
    document.removeEventListener('keydown', escClose);
    root.innerHTML = '';
  };
  function escClose(e) { if (e.key === 'Escape') close(); }
  if (onMount) onMount(root.querySelector('.modal'));
  return root.querySelector('.modal');
}

export function closeModal() { if (modalCloser) modalCloser(); modalCloser = null; }

export function confirmDialog(message, { danger = true, confirmText = 'Teruskan' } = {}) {
  return new Promise((resolve) => {
    openModal({
      title: 'Pengesahan',
      body: `<p style="margin:0">${esc(message)}</p>`,
      footer: `<button class="btn" id="c-no">Batal</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="c-yes">${esc(confirmText)}</button>`,
      onMount: (m) => {
        m.querySelector('#c-no').onclick = () => { closeModal(); resolve(false); };
        m.querySelector('#c-yes').onclick = () => { closeModal(); resolve(true); };
      },
    });
  });
}

export function withLoading(btn, label = 'Memproses…') {
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span> ${esc(label)}`;
  return () => { btn.disabled = false; btn.innerHTML = original; };
}

export const riskBadge = (level) => {
  const l = String(level || '').toLowerCase();
  const cls = l.startsWith('t') ? 'risk-tinggi' : l.startsWith('s') ? 'risk-sederhana' : l.startsWith('r') ? 'risk-rendah' : l.startsWith('h') ? 'risk-tinggi' : l.startsWith('m') ? 'risk-sederhana' : 'risk-rendah';
  return `<span class="badge ${cls}">${esc(level)}</span>`;
};
