// SmartPulse - demo history generator (deterministic pseudo-random so demos are reproducible)
import { db, uid, nowIso } from './db.js';
import { CATEGORIES } from './generator.js';

const seedArg = process.argv.includes('--force');
const existing = db.prepare('SELECT COUNT(*) AS n FROM programmes').get().n;

// deterministic LCG
let state = 20261130;
const rnd = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a, b) => a + rnd() * (b - a);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const PROFILES = {
  'Bengkel / Seminar': { rate: 0.86, spread: 0.08, reg: [45, 160], cost: [35, 70], budgetRatio: 0.94 },
  'Kursus / Latihan': { rate: 0.91, spread: 0.06, reg: [25, 70], cost: [80, 160], budgetRatio: 0.97 },
  'Program Motivasi': { rate: 0.72, spread: 0.14, reg: [80, 320], cost: [25, 55], budgetRatio: 1.06 },
  'Pertandingan': { rate: 0.83, spread: 0.11, reg: [40, 180], cost: [30, 65], budgetRatio: 1.02 },
  'Program Kesukarelawanan': { rate: 0.68, spread: 0.16, reg: [30, 120], cost: [20, 45], budgetRatio: 1.09 },
  'Sukan / Rekreasi': { rate: 0.93, spread: 0.05, reg: [60, 240], cost: [15, 40], budgetRatio: 0.9 },
  'Program Keusahawanan': { rate: 0.78, spread: 0.12, reg: [35, 140], cost: [40, 90], budgetRatio: 1.01 },
  'Ceramah / Forum': { rate: 0.62, spread: 0.18, reg: [60, 250], cost: [10, 30], budgetRatio: 0.88 },
};

const TITLES = {
  'Bengkel / Seminar': ['Bengkel Penulisan Kertas Kerja Program', 'Seminar Kepimpinan Mahasiswa', 'Bengkel Canva untuk Multimedia', 'Seminar Kesedaran Keselamatan Siber'],
  'Kursus / Latihan': ['Kursus Pengurusan Acara Peringkat Fakulti', 'Latihan Asas Keselamatan Makanan', 'Kursus Microsoft Excel untuk Analisis Data', 'Latihan Fasilitator Program Motivasi'],
  'Program Motivasi': ['Program Motivasi Pelajar Tahun Akhir', 'Program Jom Ke Kelas', 'Program Motivasi Kecemerlangan Akademik', 'Program Cakna Pelajar Baharu'],
  'Pertandingan': ['Pertandingan Inovasi Pelajar', 'Pertandingan Pidato Piala Dekan', 'Pertandingan Reka Bentuk Poster Digital', 'Pertandingan Kuiz Keusahawanan'],
  'Program Kesukarelawanan': ['Program Khidmat Komuniti Desa Sejahtera', 'Program Gotong-Royong Bersama Komuniti', 'Program Sumbangan Bakul Makanan', 'Program Mengajar Al-Quran Kanak-Kanak'],
  'Sukan / Rekreasi': ['Kejohanan Futsal Antara Fakulti', 'Program Riadah & Kayuhan Santai', 'Kejohanan Badminton Tertutup', 'Program Jom Sihat 10,000 Langkah'],
  'Program Keusahawanan': ['Program Usahawan Muda Kampus', 'Klinik Perniagaan Pelajar', 'Program Bazar Digital Mahasiswa', 'Bengkel Pemadanan Produk ke Pasaran'],
  'Ceramah / Forum': ['Ceramah Integriti Akademik', 'Forum Belanjawan Mahasiswa', 'Ceramah Kesihatan Mental', 'Forum Kerjaya Graduan Masa Depan'],
};

const ORGANISERS = [
  'Fakulti Keusahawanan dan Perniagaan',
  'Persatuan Mahasiswa Fakulti Keusahawanan dan Perniagaan',
  'Bahagian Hal Ehwal Pelajar',
  'Kelab Keusahawanan Siswa',
  'Jabatan Pengurusan Perniagaan',
];

const VENUES = [
  { name: 'Dewan Kuliah Utama (DKU), Kampus Kota', capacity: 300 },
  { name: 'Dewan Seminar Fakulti Keusahawanan dan Perniagaan', capacity: 150 },
  { name: 'Makmal Komputer 2, Bangunan Akademik', capacity: 60 },
  { name: 'Dewan Sri Tunjung, Kampus Kota', capacity: 200 },
  { name: 'Bilik Mesyuarat Utama, Aras 3', capacity: 40 },
  { name: 'Kompleks Sukan Universiti', capacity: 500 },
  { name: 'Dataran Canselori', capacity: 800 },
];

const TARGETS = ['Pelajar tahun akhir', 'Pelajar semester 1–4', 'Pelajar dan staf akademik', 'Pelajar baharu', 'Komuniti setempat'];

// month seasonality: exam/festive months score lower
const MONTH_SKEW = { 1: 0.84, 2: 0.97, 3: 1.05, 4: 1.02, 5: 1.03, 6: 0.86, 7: 1.0, 8: 1.02, 9: 0.99, 10: 1.04, 11: 0.9, 12: 0.8 };
// day-of-week skew
const DOW_SKEW = [0.92, 0.98, 1.0, 1.01, 1.02, 0.96, 1.06];

function makeRecord(date, category, idx) {
  const p = PROFILES[category];
  const month = date.getMonth() + 1;
  const dow = date.getDay();
  const venue = pick(VENUES);
  const registered = Math.round(between(p.reg[0], p.reg[1]));
  const rate = Math.min(1.05, Math.max(0.32, p.rate * MONTH_SKEW[month] * DOW_SKEW[dow] + between(-p.spread, p.spread)));
  const attended = Math.min(Math.round(registered * rate), venue.capacity);
  const costPerHead = between(p.cost[0], p.cost[1]);
  const expenditure = Math.round((attended * costPerHead + between(120, 900)) / 10) * 10;
  const budget = Math.round((expenditure / p.budgetRatio + between(-150, 150)) / 10) * 10;
  return {
    id: uid('prg_'),
    name: `${TITLES[category][idx % TITLES[category].length]} ${date.getFullYear()}`,
    category,
    organiser: pick(ORGANISERS),
    start_at: `${date.toISOString().slice(0, 10)}T08:00:00`,
    month,
    dow,
    venue: venue.name,
    venue_capacity: venue.capacity,
    target_group: pick(TARGETS),
    expected_participants: registered,
    registered,
    attended,
    budget,
    expenditure,
    status: 'completed',
    source: 'seed',
    created_at: nowIso(),
  };
}

if (existing > 0 && !seedArg) {
  console.log(`Seed dilangkau: ${existing} rekod sejarah sudah ada. Guna "npm run seed" untuk ganti.`);
} else {
  if (seedArg) db.exec('DELETE FROM programmes;');
  const insert = db.prepare(`INSERT INTO programmes
    (id,name,category,organiser,start_at,month,dow,venue,venue_capacity,target_group,expected_participants,registered,attended,budget,expenditure,status,source,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  let count = 0;
  const nowD = new Date();
  const start = new Date(nowD.getFullYear(), nowD.getMonth() - 30, 1);
  const span = 31;
  for (let m = 0; m < span; m++) {
    const monthDate = new Date(start.getFullYear(), start.getMonth() + m, 1);
    const perMonth = 1 + Math.floor(rnd() * 2.6);
    for (let k = 0; k < perMonth; k++) {
      const day = 4 + Math.floor(rnd() * 24);
      const date = new Date(monthDate.getFullYear(), monthDate.getMonth(), day);
      if (date > new Date()) continue;
      const category = CATEGORIES[Math.floor(rnd() * CATEGORIES.length)];
      const r = makeRecord(date, category, count);
      insert.run(r.id, r.name, r.category, r.organiser, r.start_at, r.month, r.dow, r.venue, r.venue_capacity,
        r.target_group, r.expected_participants, r.registered, r.attended, r.budget, r.expenditure, r.status, r.source, r.created_at);
      count++;
    }
  }
  console.log(`Seed selesai: ${count} rekod sejarah program dimasukkan.`);
}
