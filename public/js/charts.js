// SmartPulse - dependency-free SVG charts (line, bar, donut, scatter) with native tooltips.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PALETTE = ['#0f766e', '#2563eb', '#7c3aed', '#b45309', '#0891b2', '#be123c', '#4d7c0f', '#475569'];

function svgWrap(inner, { height = 220, label = '', preserve = 'none' } = {}) {
  return `<svg viewBox="0 0 720 ${height}" preserveAspectRatio="${preserve}" role="img" aria-label="${esc(label)}"
    style="width:100%;height:${height}px;display:block;overflow:visible">${inner}</svg>`;
}

const axisColor = 'var(--line-strong)';
const textColor = 'var(--muted)';

function niceMax(v) {
  if (!v || v <= 0) return 10;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

export function lineChart(el, { labels = [], series = [], height = 220, format = (v) => v, area = true } = {}) {
  const W = 720;
  const H = height;
  const pad = { l: 46, r: 14, t: 14, b: 26 };
  const all = series.flatMap((s) => s.points.filter((v) => v !== null && v !== undefined));
  const max = niceMax(Math.max(...all, 1));
  const min = Math.min(0, ...all);
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, labels.length - 1);
  const y = (v) => pad.t + (1 - (v - min) / (max - min || 1)) * (H - pad.t - pad.b);

  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const gy = pad.t + f * (H - pad.t - pad.b);
    const val = max - f * (max - min);
    return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" stroke="${axisColor}" stroke-dasharray="3 4" stroke-width="1"/>` +
      `<text x="${pad.l - 8}" y="${gy + 4}" text-anchor="end" font-size="10.5" fill="${textColor}">${esc(format(Math.round(val)))}</text>`;
  }).join('');

  const lines = series.map((s, si) => {
    const color = s.color || PALETTE[si % PALETTE.length];
    const pts = s.points.map((v, i) => (v === null || v === undefined ? null : [x(i), y(v)]));
    const d = pts.reduce((acc, p, i) => {
      if (!p) return acc + '';
      const prev = pts[i - 1];
      return acc + (prev ? ` L${p[0].toFixed(1)},${p[1].toFixed(1)}` : ` M${p[0].toFixed(1)},${p[1].toFixed(1)}`);
    }, '');
    const areaPath = area && s.fill !== false
      ? `<path d="${d} L${x(labels.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z" fill="${color}" opacity=".10"/>`
      : '';
    const dots = pts.filter(Boolean).map((p, i) => {
      const v = s.points.filter((q) => q !== null && q !== undefined)[i];
      return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.4" fill="#fff" stroke="${color}" stroke-width="2"><title>${esc(s.name)} · ${esc(labels[i])}: ${esc(format(v))}</title></circle>`;
    }).join('');
    return `${areaPath}<path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
  }).join('');

  const xlabels = labels.map((l, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="${textColor}">${esc(l)}</text>`).join('');
  el.innerHTML = svgWrap(grid + lines + xlabels, { height, label: 'Carta garis' });
  return el;
}

export function barChart(el, { bars = [], height = 220, format = (v) => v, horizontal = false } = {}) {
  const W = 720;
  const H = height;
  if (horizontal) {
    const pad = { l: 150, r: 40, t: 8, b: 8 };
    const rowH = Math.min(34, (H - pad.t - pad.b) / Math.max(1, bars.length));
    const max = Math.max(...bars.map((b) => b.value), 1);
    const inner = bars.map((b, i) => {
      const w = ((W - pad.l - pad.r) * b.value) / max;
      const yy = pad.t + i * rowH;
      const color = b.color || PALETTE[i % PALETTE.length];
      return `<text x="${pad.l - 10}" y="${yy + rowH * 0.62}" text-anchor="end" font-size="11" fill="${textColor}">${esc(b.label)}</text>` +
        `<rect x="${pad.l}" y="${yy + 4}" width="${Math.max(2, w)}" height="${Math.max(8, rowH - 12)}" rx="4" fill="${color}" opacity=".9"><title>${esc(b.label)}: ${esc(format(b.value))}</title></rect>` +
        `<text x="${pad.l + w + 8}" y="${yy + rowH * 0.62}" font-size="10.5" fill="${textColor}">${esc(format(b.value))}</text>`;
    }).join('');
    el.innerHTML = svgWrap(inner, { height, label: 'Carta bar' });
    return el;
  }
  const pad = { l: 40, r: 12, t: 14, b: 30 };
  const max = niceMax(Math.max(...bars.map((b) => b.value), 1));
  const slot = (W - pad.l - pad.r) / Math.max(1, bars.length);
  const bw = Math.min(46, slot * 0.62);
  const inner = bars.map((b, i) => {
    const h = ((H - pad.t - pad.b) * b.value) / max;
    const bx = pad.l + i * slot + (slot - bw) / 2;
    const color = b.color || PALETTE[i % PALETTE.length];
    return `<rect x="${bx}" y="${H - pad.b - h}" width="${bw}" height="${Math.max(1, h)}" rx="4" fill="${color}" opacity=".9"><title>${esc(b.label)}: ${esc(format(b.value))}</title></rect>` +
      `<text x="${bx + bw / 2}" y="${H - pad.b - h - 5}" text-anchor="middle" font-size="10.5" fill="${textColor}">${esc(format(b.value))}</text>` +
      `<text x="${bx + bw / 2}" y="${H - 10}" text-anchor="middle" font-size="10" fill="${textColor}">${esc(b.label)}</text>`;
  }).join('');
  const axis = `<line x1="${pad.l}" x2="${W - pad.r}" y1="${H - pad.b}" y2="${H - pad.b}" stroke="${axisColor}"/>`;
  el.innerHTML = svgWrap(axis + inner, { height, label: 'Carta bar' });
  return el;
}

export function donutChart(el, { slices = [], height = 220, centerValue = '', centerLabel = '', format = (v) => v } = {}) {
  const total = slices.reduce((s, x) => s + (x.value || 0), 0) || 1;
  const R = 74;
  const r = 48;
  const cx = 110;
  const cy = height / 2;
  let a0 = -Math.PI / 2;
  const arcs = slices.map((s, i) => {
    const frac = (s.value || 0) / total;
    const a1 = a0 + frac * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad, ang) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1), [x2, y2] = p(r, a1), [x3, y3] = p(r, a0);
    const color = s.color || PALETTE[i % PALETTE.length];
    const d = frac >= 0.999
      ? `M${cx - R},${cy} a${R},${R} 0 1,0 ${R * 2},0 a${R},${R} 0 1,0 ${-R * 2},0 M${cx - r},${cy} a${r},${r} 0 1,1 ${r * 2},0 a${r},${r} 0 1,1 ${-r * 2},0`
      : `M${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} L${x2.toFixed(2)},${y2.toFixed(2)} A${r},${r} 0 ${large} 0 ${x3.toFixed(2)},${y3.toFixed(2)} Z`;
    a0 = a1;
    return `<path d="${d}" fill="${color}" fill-rule="evenodd" opacity=".92"><title>${esc(s.label)}: ${esc(format(s.value))} (${Math.round(frac * 100)}%)</title></path>`;
  }).join('');

  const legend = slices.map((s, i) => `
    <g transform="translate(230, ${18 + i * 22})">
      <rect width="9" height="9" rx="2" y="3" fill="${s.color || PALETTE[i % PALETTE.length]}"/>
      <text x="16" y="11" font-size="11.5" fill="var(--ink-2)">${esc(s.label)}</text>
      <text x="430" y="11" font-size="11.5" text-anchor="end" fill="${textColor}">${esc(format(s.value))}</text>
    </g>`).join('');

  const center = `<text x="${cx}" y="${cy + 2}" text-anchor="middle" font-size="26" font-weight="700" fill="var(--ink)">${esc(centerValue)}</text>
    <text x="${cx}" y="${cy + 22}" text-anchor="middle" font-size="10.5" fill="${textColor}">${esc(centerLabel)}</text>`;

  el.innerHTML = svgWrap(arcs + center + legend, { height, label: 'Carta donat', preserve: 'xMinYMid meet' });
  return el;
}

export function scatterChart(el, { points = [], height = 260, xLabel = '', yLabel = '', formatX = (v) => v, formatY = (v) => v, line = null } = {}) {
  const W = 720;
  const H = height;
  const pad = { l: 48, r: 16, t: 14, b: 34 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xMax = niceMax(Math.max(...xs, 1));
  const yMax = niceMax(Math.max(...ys, 1));
  const X = (v) => pad.l + (v / xMax) * (W - pad.l - pad.r);
  const Y = (v) => H - pad.b - (v / yMax) * (H - pad.t - pad.b);

  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const gy = pad.t + f * (H - pad.t - pad.b);
    return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${gy}" y2="${gy}" stroke="${axisColor}" stroke-dasharray="3 4"/>` +
      `<text x="${pad.l - 8}" y="${gy + 4}" text-anchor="end" font-size="10.5" fill="${textColor}">${esc(formatY(Math.round(yMax * (1 - f))))}</text>`;
  }).join('');

  const diag = line === 'identity'
    ? `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(Math.min(xMax, yMax))}" y2="${Y(Math.min(xMax, yMax))}" stroke="var(--line-strong)" stroke-dasharray="5 5"/>`
    : '';

  const dots = points.map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4.2" fill="${p.color || '#0f766e'}" opacity=".78"><title>${esc(p.label || '')} · ${esc(formatX(p.x))} vs ${esc(formatY(p.y))}</title></circle>`).join('');

  el.innerHTML = svgWrap(
    grid + diag + dots +
    `<text x="${(W + pad.l) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="${textColor}">${esc(xLabel)}</text>` +
    `<text x="12" y="${H / 2}" text-anchor="middle" font-size="10.5" fill="${textColor}" transform="rotate(-90 12 ${H / 2})">${esc(yLabel)}</text>`,
    { height, label: 'Carta serakan' },
  );
  return el;
}

export function sparkline(values = [], { color = '#0f766e', height = 34 } = {}) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const W = 120;
  const pts = values.map((v, i) => {
    const x = (i * W) / Math.max(1, values.length - 1);
    const y = height - 4 - ((v - min) / (max - min || 1)) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<svg viewBox="0 0 ${W} ${height}" style="width:100%;height:${height}px" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/></svg>`;
}
