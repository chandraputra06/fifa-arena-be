// Server Express FIFA ARENA (fokus ID3).
//   - /api/*      → hasil ID3 dalam JSON (semua hitungan di backend)
//   - selain /api → menyajikan web/dist (mode produksi, setelah `npm run build`)
// Jalankan: npm start  (http://localhost:3000)

import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ringkasan, analisisData, analisisId3, pohonBertahap, analisisKedalaman, prediksiId3,
  telusurMatch, analisisGalatId3, latihId3, nilaiResmi, OPSI_ID3, OPSI_ID3_PENUH,
} from './analisis.js';
import { analisisMini } from './id3/mini.js';
import { daftarKasus } from './id3/kasus.js';
import { langkahSimpul, langkahMini, langkahKasus, langkahPlayground } from './id3/langkah.js';
import { FITUR, KELAS } from './data/muat.js';

const __filename = fileURLToPath(import.meta.url);
const DIR_DIST = join(dirname(__filename), '..', 'web', 'dist');
export const PORT = Number(process.env.PORT) || 3000;
// 0.0.0.0 supaya bisa dihubungi dari luar kontainer (Railway). Di laptop tetap bisa dibuka lewat localhost.
export const HOST = process.env.HOST || '0.0.0.0';

// Batas Playground (PRD_REVISI_ID3 bagian 3.3).
export const BATAS_PLAYGROUND = { baris: [2, 40], maksKedalaman: [1, 4], minSampel: [1, 20] };

class GalatInput extends Error {
  constructor(pesan) {
    super(pesan);
    this.status = 400;
  }
}

// ---------------------------------------------------------------- pembaca input
// Bilangan bulat dalam rentang [min, maks]; kosong → bawaan.
function bacaBulat(nilai, nama, [min, maks], bawaan) {
  if (nilai === undefined || nilai === '' || nilai === null) return bawaan;
  const x = typeof nilai === 'string' ? Number(nilai.trim()) : nilai;
  if (typeof x !== 'number' || !Number.isInteger(x) || x < min || x > maks) {
    throw new GalatInput(`${nama} harus bilangan bulat ${min} sampai ${maks}.`);
  }
  return x;
}

function bacaTeks(teks, nama) {
  if (teks === undefined || teks === '') return null;
  if (typeof teks !== 'string' || teks.length > 64) throw new GalatInput(`Parameter ${nama} tidak valid.`);
  return teks.trim();
}

// Nilai kategori: huruf kecil diterima dan diubah ke huruf besar.
const rapikan = (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v);

function bacaFitur(sumber, awalan = '') {
  const daftar = nilaiResmi();
  const hasil = {};
  for (const f of FITUR) {
    const v = rapikan(sumber?.[f]);
    if (!daftar[f].includes(v)) throw new GalatInput(`${awalan}Fitur "${f}" harus salah satu dari: ${daftar[f].join(', ')}.`);
    hasil[f] = v;
  }
  return hasil;
}

function bacaInputFitur(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GalatInput('Body harus JSON berisi 4 fitur.');
  return bacaFitur(body);
}

// Body Playground: { baris:[{4 fitur, label}], maksKedalaman, minSampel }.
export function bacaPlayground(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new GalatInput('Body harus JSON berisi baris, maksKedalaman, dan minSampel.');
  const { baris } = body;
  const [minBaris, maksBaris] = BATAS_PLAYGROUND.baris;
  if (!Array.isArray(baris)) throw new GalatInput('baris harus berupa daftar (array).');
  if (baris.length < minBaris || baris.length > maksBaris) {
    throw new GalatInput(`Jumlah baris harus ${minBaris} sampai ${maksBaris} (sekarang ${baris.length}).`);
  }
  const bersih = baris.map((b, i) => {
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new GalatInput(`Baris ${i + 1} harus berupa objek.`);
    const fitur = bacaFitur(b, `Baris ${i + 1}: `);
    const label = rapikan(b.label);
    if (!KELAS.includes(label)) throw new GalatInput(`Baris ${i + 1}: label harus salah satu dari: ${KELAS.join(', ')}.`);
    return { ...fitur, label };
  });
  return {
    baris: bersih,
    maksKedalaman: bacaBulat(body.maksKedalaman, 'maksKedalaman', BATAS_PLAYGROUND.maksKedalaman, 2),
    minSampel: bacaBulat(body.minSampel, 'minSampel', BATAS_PLAYGROUND.minSampel, 1),
  };
}

// ?maks=0..4 atau "penuh"; ?min=0..500. Bawaan: kedalaman 2, minSampel 20 (penuh → minSampel 0).
function bacaOpsiBertahap(query) {
  const teksMaks = typeof query.maks === 'string' ? query.maks.trim().toLowerCase() : query.maks;
  if (teksMaks === 'penuh') {
    return { maksKedalaman: Infinity, minSampel: bacaBulat(query.min, 'min', [0, 500], OPSI_ID3_PENUH.minSampel) };
  }
  return {
    maksKedalaman: bacaBulat(query.maks, 'maks (atau "penuh")', [0, 4], OPSI_ID3.maksKedalaman),
    minSampel: bacaBulat(query.min, 'min', [0, 500], OPSI_ID3.minSampel),
  };
}

// simpul=tepat_sasaran:LEBIH,penguasaan_bola:DOMINAN → [['tepat_sasaran','LEBIH'], ...]
function bacaJalur(teks) {
  if (teks === undefined || teks === '') return [];
  if (typeof teks !== 'string' || teks.length > 400) throw new GalatInput('Parameter simpul tidak valid.');
  return teks.split(',').map((bagian) => {
    const [atribut, nilai] = bagian.split(':').map((x) => x?.trim());
    if (!FITUR.includes(atribut) || !nilai) {
      throw new GalatInput(`simpul harus berbentuk atribut:NILAI dipisah koma, atribut salah satu dari: ${FITUR.join(', ')}.`);
    }
    return [atribut, nilai.toUpperCase()];
  });
}

// RangeError dari analisis (mis. pertandingan tidak ada) dijadikan 404.
const atauTidakAda = (fn) => {
  try {
    return fn();
  } catch (galat) {
    if (galat instanceof RangeError) {
      const e = new GalatInput(galat.message);
      e.status = 404;
      throw e;
    }
    throw galat;
  }
};

// Hasil tanpa parameter cukup dihitung sekali.
const cache = new Map();
const sekali = (kunci, fn) => {
  if (!cache.has(kunci)) cache.set(kunci, fn());
  return cache.get(kunci);
};

export const DAFTAR_ENDPOINT = [
  { metode: 'GET', path: '/api/ringkasan', isi: 'KPI, jawaban utama, dan 7 langkah perjalanan belajar ID3' },
  { metode: 'GET', path: '/api/data', isi: 'contoh baris mentah → kategori, aturan diskretisasi, distribusi fitur latih/uji' },
  { metode: 'GET', path: '/api/id3', isi: 'pohon kedalaman 2, gain akar & level 2, aturan + evaluasi per aturan, confusion matrix, metrik' },
  { metode: 'GET', path: '/api/id3/bertahap?maks=2&min=20', isi: 'langkah pembangunan pohon untuk animasi (maks 0–4 atau penuh)' },
  { metode: 'GET', path: '/api/id3/kedalaman', isi: 'kurva kedalaman: akurasi latih vs uji' },
  { metode: 'GET', path: '/api/id3/mini', isi: 'contoh mini 12 baris + langkah hitungnya' },
  { metode: 'POST', path: '/api/id3/latih', isi: 'Playground: body { baris, maksKedalaman, minSampel } → pohon + langkah' },
  { metode: 'POST', path: '/api/id3/prediksi', isi: 'body 4 fitur → kelas, jalur, keyakinan daun' },
  { metode: 'GET', path: '/api/id3/telusur/:kode/:idPemain', isi: 'telusur pertandingan nyata: data mentah, fitur, jalur, prediksi vs hasil asli' },
  { metode: 'GET', path: '/api/id3/galat', isi: 'FP/FN beserta komposisi hasil asli dan contohnya' },
  { metode: 'GET', path: '/api/kasus', isi: '12 kasus contoh ID3' },
  { metode: 'GET', path: '/api/langkah/id3?simpul=…&pohon=…&data=asli|mini atau ?kasus=…', isi: 'langkah perhitungan (rumus, substitusi, hasil)' },
];

// sajikanWeb: false untuk deploy API saja (Railway), karena frontend ada di Vercel.
export function buatApp({ sajikanWeb = existsSync(DIR_DIST) } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.NODE_ENV !== 'production') app.use(cors());
  app.use(express.json({ limit: '20kb' }));

  const api = express.Router();
  api.get('/', (req, res) => res.json({ nama: 'FIFA ARENA API · ID3', endpoint: DAFTAR_ENDPOINT }));
  // Cek kesehatan untuk Railway (healthcheckPath). Sengaja tidak masuk DAFTAR_ENDPOINT karena bukan bagian materi ID3.
  api.get('/sehat', (req, res) => res.json({ ok: true }));
  api.get('/ringkasan', (req, res) => res.json(ringkasan()));
  api.get('/data', (req, res) => res.json(analisisData()));
  api.get('/kasus', (req, res) => res.json(sekali('kasus', () => ({ jumlah: daftarKasus().length, kasus: daftarKasus() }))));

  const rId3 = express.Router();
  rId3.get('/', (req, res) => res.json(analisisId3()));
  rId3.get('/bertahap', (req, res) => res.json(pohonBertahap(bacaOpsiBertahap(req.query))));
  rId3.get('/kedalaman', (req, res) => res.json(analisisKedalaman()));
  rId3.get('/mini', (req, res) => res.json(sekali('mini', () => ({ ...analisisMini(), langkahHitung: langkahMini() }))));
  rId3.post('/latih', (req, res) => {
    const { baris, maksKedalaman, minSampel } = bacaPlayground(req.body);
    const hasil = latihId3(baris, { maksKedalaman, minSampel });
    res.json({ ...hasil, langkahHitung: langkahPlayground(hasil) });
  });
  rId3.post('/prediksi', (req, res) => res.json(prediksiId3(bacaInputFitur(req.body))));
  rId3.get('/telusur/:kode/:idPemain', (req, res) => {
    const kode = bacaTeks(req.params.kode, 'kode')?.toUpperCase();
    const idPemain = bacaBulat(req.params.idPemain, 'idPemain', [1, 100000]);
    res.json(atauTidakAda(() => telusurMatch(kode, idPemain)));
  });
  rId3.get('/galat', (req, res) => res.json(analisisGalatId3()));
  api.use('/id3', rId3);

  api.get('/langkah/id3', (req, res) => {
    const kasus = bacaTeks(req.query.kasus, 'kasus');
    if (kasus) return res.json(langkahKasus(kasus.toUpperCase()));
    res.json(langkahSimpul({
      pohon: bacaTeks(req.query.pohon, 'pohon') ?? 'kedalaman2',
      jalur: bacaJalur(req.query.simpul),
      data: bacaTeks(req.query.data, 'data') ?? 'asli',
    }));
  });

  api.use((req, res) => res.status(404).json({ error: `Endpoint ${req.method} ${req.originalUrl} tidak ada.` }));
  app.use('/api', api);

  // Mode produksi: sajikan hasil build React, dan arahkan rute SPA ke index.html.
  if (sajikanWeb) {
    app.use(express.static(DIR_DIST));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || !req.accepts('html')) return next();
      res.sendFile(join(DIR_DIST, 'index.html'));
    });
  }

  // Penanganan galat: input salah → 400 (atau 404), JSON rusak → 400, selain itu → 500.
  app.use((err, req, res, next) => {
    const status = err.status ?? err.statusCode ?? 500;
    if (status >= 500) console.error(err);
    const pesan = err.type === 'entity.parse.failed'
      ? 'Body bukan JSON yang valid.'
      : err.type === 'entity.too.large'
        ? 'Body terlalu besar.'
        : err.message;
    res.status(status).json({ error: status >= 500 ? 'Terjadi kesalahan di server.' : pesan });
  });
  return app;
}

// Hanya mendengarkan port bila file ini dijalankan langsung (bukan saat di-import tes).
// `node server/server.js --api-saja` (npm run start:api) tidak menyajikan web/dist.
if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  const sajikanWeb = !process.argv.includes('--api-saja') && existsSync(DIR_DIST);
  const server = buatApp({ sajikanWeb }).listen(PORT, HOST, () => {
    console.log(`FIFA ARENA API (ID3) jalan di http://localhost:${PORT}/api (host ${HOST})`);
    if (sajikanWeb) console.log(`Dashboard: http://localhost:${PORT}`);
  });
  // Railway mengirim SIGTERM saat redeploy: tutup server dengan rapi.
  for (const sinyal of ['SIGTERM', 'SIGINT']) {
    process.once(sinyal, () => server.close(() => process.exit(0)));
  }
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} sudah dipakai. Tutup proses lain atau jalankan: PORT=3001 npm start`);
      process.exit(1);
    }
    throw err;
  });
}
