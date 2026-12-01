// SmartPulse - Module 2: AI Forecasting (explainable statistical engine)
// No LLM is used for numbers: predictions are computed from historical records so every figure is auditable.

const HALF_LIFE_MONTHS = 24;
const SHRINK_K = 6; // pseudo-observations pulling factors back to 1.0
const Z80 = 1.2816; // 80% interval

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const median = (arr) => {
  const a = arr.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
};
const mean = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 0);
const stddev = (arr) => {
  if (arr.length < 2) return null;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1));
};
const round = (v) => (v === null || v === undefined || Number.isNaN(v) ? null : Math.round(v));

function ageMonths(startAt, refIso = new Date().toISOString()) {
  const d = new Date(startAt);
  if (Number.isNaN(d.getTime())) return 999;
  const ref = new Date(refIso);
  return Math.max(0, (ref - d) / (1000 * 60 * 60 * 24 * 30.44));
}

function isUsable(r) {
  return (
    Number(r.registered) > 0 &&
    Number(r.attended) >= 0 &&
    Number(r.attended) <= Number(r.registered) * 1.5
  );
}

// ---------------------------------------------------------------- model
export function buildModel(records, refIso = new Date().toISOString(), excludeId = null) {
  const rows = records.filter((r) => r.id !== excludeId && isUsable(r));
  const w = (r) => 0.5 ** (ageMonths(r.start_at, refIso) / HALF_LIFE_MONTHS);

  const globalWeighted = rows.reduce(
    (acc, r) => {
      const weight = w(r);
      acc.reg += Number(r.registered) * weight;
      acc.att += Number(r.attended) * weight;
      acc.n += weight;
      return acc;
    },
    { reg: 0, att: 0, n: 0 },
  );
  const globalRate = globalWeighted.reg > 0 ? globalWeighted.att / globalWeighted.reg : 0.8;

  const categories = {};
  const byCat = new Map();
  for (const r of rows) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category).push(r);
  }

  for (const [cat, list] of byCat) {
    const wsum = list.reduce((s, r) => s + w(r), 0);
    const rate = wsum > 0 ? list.reduce((s, r) => s + (Number(r.attended) / Number(r.registered)) * w(r), 0) / wsum : globalRate;
    const costs = list
      .filter((r) => Number(r.attended) > 0 && Number(r.expenditure) > 0)
      .map((r) => Number(r.expenditure) / Number(r.attended));
    const budgetRatios = list
      .filter((r) => Number(r.budget) > 0 && Number(r.expenditure) > 0)
      .map((r) => Number(r.expenditure) / Number(r.budget));
    const logRatios = list
      .filter((r) => Number(r.registered) > 0)
      .map((r) => Math.log(clamp(Number(r.attended) / Number(r.registered), 0.05, 1.5)));
    const regs = list.map((r) => Number(r.registered)).filter((x) => x > 0);

    categories[cat] = {
      n: list.length,
      showUpRate: rate,
      costPerAttendee: median(costs),
      budgetRatio: median(budgetRatios),
      logSd: stddev(logRatios),
      medianRegistrations: median(regs),
      avgAttendance: round(mean(list.map((r) => Number(r.attended)))),
    };
  }

  // Month and day-of-week factors, shrunk towards 1.0 to avoid over-fitting small samples.
  const monthAgg = Array.from({ length: 13 }, () => ({ s: 0, n: 0 }));
  const dowAgg = Array.from({ length: 7 }, () => ({ s: 0, n: 0 }));
  for (const r of rows) {
    const base = categories[r.category]?.showUpRate ?? globalRate;
    const ratio = Number(r.attended) / Number(r.registered);
    const weight = w(r);
    const mIdx = Number(r.month) || new Date(r.start_at).getMonth() + 1;
    const dIdx = Number(r.dow ?? new Date(r.start_at).getDay());
    if (mIdx >= 1 && mIdx <= 12) {
      monthAgg[mIdx].s += (ratio / base) * weight;
      monthAgg[mIdx].n += weight;
    }
    if (dIdx >= 0 && dIdx <= 6) {
      dowAgg[dIdx].s += (ratio / base) * weight;
      dowAgg[dIdx].n += weight;
    }
  }
  const monthFactor = monthAgg.map((a) => (a.n > 0 ? clamp((a.s + SHRINK_K) / (a.n + SHRINK_K), 0.6, 1.35) : 1));
  const dowFactor = dowAgg.map((a) => (a.n > 0 ? clamp((a.s + SHRINK_K) / (a.n + SHRINK_K), 0.85, 1.15) : 1));

  return {
    globalRate,
    globalLogSd: stddev(rows.map((r) => Math.log(clamp(Number(r.attended) / Math.max(1, Number(r.registered)), 0.05, 1.5)))),
    totalRecords: rows.length,
    categories,
    monthFactor,
    dowFactor,
    builtAt: refIso,
  };
}

// ---------------------------------------------------------------- prediction
export function predict(input, records, refIso = new Date().toISOString()) {
  const notes = [];
  const model = buildModel(records, refIso);
  const dateStr = input.date || refIso.slice(0, 10);
  const d = new Date(`${dateStr}T00:00:00`);
  const validDate = !Number.isNaN(d.getTime());
  const month = validDate ? d.getMonth() + 1 : new Date(refIso).getMonth() + 1;
  const dow = validDate ? d.getDay() : new Date(refIso).getDay();

  const catStats = model.categories[input.category];
  const globalFallback = !catStats || catStats.n < 3;
  const baseRate = catStats ? catStats.showUpRate : model.globalRate;
  const mFactor = model.monthFactor[month] ?? 1;
  const dFactor = model.dowFactor[dow] ?? 1;

  const expected = Number(input.expectedParticipants) > 0 ? Number(input.expectedParticipants) : catStats?.medianRegistrations ?? 0;
  if (!(Number(input.expectedParticipants) > 0)) {
    notes.push({
      level: 'info',
      text: `Jumlah peserta dijangka tidak diberi — model menggunakan median sejarah kategori (${expected} pendaftaran).`,
    });
  }

  const rate = clamp(baseRate * mFactor * dFactor, 0.3, 1.08);
  const capacity = Number(input.venueCapacity) > 0 ? Number(input.venueCapacity) : null;
  let predicted = expected > 0 ? Math.round(expected * rate) : 0;
  let cappedByCapacity = false;
  if (capacity && predicted > capacity) {
    predicted = capacity;
    cappedByCapacity = true;
    notes.push({
      level: 'warn',
      text: `Unjuran kehadiran melebihi kapasiti tempat (${capacity}). Model mengehadkan unjuran kepada kapasiti — pertimbangkan tempat lebih besar atau had pendaftaran.`,
    });
  }

  const sd = (catStats?.logSd ?? model.globalLogSd ?? 0.15) || 0.15;
  const low = Math.max(0, Math.round(predicted * Math.exp(-Z80 * sd)));
  const high = Math.round(predicted * Math.exp(Z80 * sd));

  // expenditure
  const budget = Number(input.budget) > 0 ? Number(input.budget) : null;
  const ratio = catStats?.budgetRatio ?? median(records.filter((r) => Number(r.budget) > 0 && Number(r.expenditure) > 0).map((r) => Number(r.expenditure) / Number(r.budget))) ?? 1;
  const costPerHead = catStats?.costPerAttendee ?? median(records.filter((r) => Number(r.attended) > 0 && Number(r.expenditure) > 0).map((r) => Number(r.expenditure) / Number(r.attended))) ?? null;

  let expenditure = null;
  let expenditureBasis = null;
  if (budget) {
    expenditure = Math.round(budget * ratio);
    expenditureBasis = 'budget';
  } else if (costPerHead && predicted > 0) {
    expenditure = Math.round(costPerHead * predicted);
    expenditureBasis = 'cost_per_head';
  }

  // resources
  const att = predicted;
  const resources = [
    { item: 'AJK / urus setia', qty: Math.max(5, Math.ceil(att / 10)), unit: 'orang' },
    { item: 'Fasilitator / penceramah', qty: Math.max(2, Math.ceil(att / 25)), unit: 'orang' },
    { item: 'Kaunter pendaftaran', qty: Math.max(1, Math.ceil(att / 50)), unit: 'kaunter' },
    { item: 'Pek makanan & minuman', qty: Math.ceil(att * 1.05), unit: 'pek' },
    { item: 'Sijil penyertaan', qty: Math.ceil(att * 1.1), unit: 'keping' },
    { item: 'Kerusi & meja', qty: Math.ceil(att * 1.1), unit: 'set' },
    { item: 'Buku program / edaran', qty: Math.ceil(att * 0.9), unit: 'naskhah' },
    { item: 'Petugas keselamatan / perubatan', qty: Math.max(2, Math.ceil(att / 40)), unit: 'orang' },
  ];

  // risk
  const risks = [];
  let score = 0;
  const utilisation = capacity ? predicted / capacity : null;

  if (cappedByCapacity || (utilisation && utilisation > 0.9)) {
    score += 30;
    risks.push({ level: 'tinggi', text: `Kapasiti tempat hampir/sudah penuh (${capacity ? Math.round(utilisation * 100) : '—'}% digunakan).` });
  } else if (utilisation && utilisation > 0.75) {
    score += 15;
    risks.push({ level: 'sederhana', text: `Penggunaan kapasiti tinggi (${Math.round(utilisation * 100)}%) — ruang untuk daftar lewat terhad.` });
  }
  if (globalFallback) {
    score += 20;
    risks.push({ level: 'tinggi', text: `Data sejarah kategori "${input.category}" tidak mencukupi (${catStats?.n ?? 0} rekod) — unjuran menggunakan kadar global.` });
  }
  if (sd > 0.22) {
    score += 15;
    risks.push({ level: 'sederhana', text: 'Kadar kehadiran sejarah kategori ini tidak konsisten (variasi tinggi).' });
  }
  if (validDate) {
    const leadDays = Math.round((d - new Date(new Date().toISOString().slice(0, 10))) / 86400000);
    if (leadDays < 0) {
      score += 40;
      risks.push({ level: 'tinggi', text: 'Tarikh program sudah berlalu — unjuran ini hanya sesuai untuk semakan selepas program.' });
    } else if (leadDays < 14) {
      score += 20;
      risks.push({ level: 'sederhana', text: `Tempoh promosi terlalu singkat (${leadDays} hari dari sekarang) — risiko pendaftaran rendah.` });
    }
  }
  if (expenditure && budget && expenditure > budget * 1.05) {
    score += 20;
    risks.push({ level: 'sederhana', text: `Sejarah kategori menunjukkan perbelanjaan melebihi bajet (${Math.round((expenditure / budget - 1) * 100)}%).` });
  }
  if (mFactor < 0.92) {
    score += 10;
    risks.push({ level: 'rendah', text: 'Bulan program secara sejarah mencatatkan kehadiran lebih rendah daripada purata kategori.' });
  }

  const riskLevel = score >= 45 ? 'Tinggi' : score >= 20 ? 'Sederhana' : 'Rendah';
  const confidence = globalFallback || model.totalRecords < 15 ? 'Rendah' : sd > 0.22 ? 'Sederhana' : 'Tinggi';

  const comparables = records
    .filter((r) => r.category === input.category && isUsable(r))
    .sort((a, b) => new Date(b.start_at) - new Date(a.start_at))
    .slice(0, 5)
    .map((r) => ({
      name: r.name,
      date: r.start_at?.slice(0, 10),
      registered: r.registered,
      attended: r.attended,
      rate: Number(r.registered) ? +(Number(r.attended) / Number(r.registered)).toFixed(3) : null,
      expenditure: r.expenditure,
    }));

  return {
    input: { ...input, date: dateStr },
    prediction: {
      attendance: predicted,
      attendanceRate: expected > 0 ? +rate.toFixed(3) : null,
      interval: { low, high, confidence: '80%' },
      expenditure,
      expenditureBasis,
      capacityUtilisation: utilisation ? +utilisation.toFixed(3) : null,
      riskLevel,
      riskScore: score,
      confidence,
    },
    drivers: [
      { label: `Kadar kehadiran asas kategori (${input.category})`, value: +baseRate.toFixed(3), effect: 'asas' },
      { label: 'Faktor bulan program', value: +mFactor.toFixed(3), effect: mFactor >= 1 ? 'menaikkan' : 'menurunkan' },
      { label: 'Faktor hari program', value: +dFactor.toFixed(3), effect: dFactor >= 1 ? 'menaikkan' : 'menurunkan' },
      { label: 'Pendaftaran dijangka (input)', value: expected, effect: 'input' },
      { label: 'Had kapasiti tempat', value: capacity, effect: capacity ? 'siling' : 'tiada' },
    ],
    resources,
    risks,
    notes,
    comparables,
    modelInfo: {
      recordsUsed: model.totalRecords,
      categoryRecords: catStats?.n ?? 0,
      showUpRateGlobal: +model.globalRate.toFixed(3),
      costPerAttendee: costPerHead ? Math.round(costPerHead) : null,
      method: 'Kadar kehadiran berwajaran resensi × faktor bulan × faktor hari, diselaraskan dengan kapasiti tempat',
      builtAt: model.builtAt,
    },
  };
}

// ---------------------------------------------------------------- validation
export function backtest(records, refIso = new Date().toISOString()) {
  const usable = records.filter(isUsable);
  if (usable.length < 5) return { n: 0, mae: null, rmse: null, mape: null, r2: null, withinInterval: null };
  const errors = [];
  const rels = [];
  const actuals = [];
  let covered = 0;
  for (const r of usable) {
    const model = buildModel(records, refIso, r.id);
    const cat = model.categories[r.category];
    const base = cat ? cat.showUpRate : model.globalRate;
    const mF = model.monthFactor[Number(r.month) || new Date(r.start_at).getMonth() + 1] ?? 1;
    const dF = model.dowFactor[Number(r.dow ?? new Date(r.start_at).getDay())] ?? 1;
    const rate = clamp(base * mF * dF, 0.3, 1.08);
    const pred = Number(r.registered) * rate;
    const sd = (cat?.logSd ?? model.globalLogSd ?? 0.15) || 0.15;
    const low = pred * Math.exp(-Z80 * sd);
    const high = pred * Math.exp(Z80 * sd);
    if (Number(r.attended) >= low && Number(r.attended) <= high) covered++;
    errors.push(Math.abs(pred - Number(r.attended)));
    actuals.push({ pred, actual: Number(r.attended) });
    if (Number(r.attended) > 0) rels.push(Math.abs(pred - Number(r.attended)) / Number(r.attended));
  }
  const mae = mean(errors);
  const rmse = Math.sqrt(mean(errors.map((e) => e * e)));
  const actualMean = mean(actuals.map((a) => a.actual));
  const ssRes = actuals.reduce((s, a) => s + (a.actual - a.pred) ** 2, 0);
  const ssTot = actuals.reduce((s, a) => s + (a.actual - actualMean) ** 2, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : null;
  return {
    n: usable.length,
    mae: +mae.toFixed(1),
    rmse: +rmse.toFixed(1),
    mape: +(mean(rels) * 100).toFixed(1),
    r2: r2 === null ? null : +r2.toFixed(3),
    withinInterval: +((covered / usable.length) * 100).toFixed(1),
  };
}

export function categorySummary(records) {
  const byCat = new Map();
  for (const r of records.filter(isUsable)) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category).push(r);
  }
  return [...byCat.entries()].map(([category, list]) => ({
    category,
    records: list.length,
    avgAttendance: round(mean(list.map((r) => Number(r.attended)))),
    avgRate: +(mean(list.map((r) => Number(r.attended) / Number(r.registered)))).toFixed(3),
    totalExpenditure: round(list.reduce((s, r) => s + (Number(r.expenditure) || 0), 0)),
    lastProgramme: list.map((r) => r.start_at).sort().slice(-1)[0]?.slice(0, 10) ?? null,
  })).sort((a, b) => b.records - a.records);
}
