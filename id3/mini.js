// Contoh Mini: 6 pertandingan (12 baris) dari data latih asli, untuk mengajarkan ID3 dengan tangan.
// Data tetap (PRD_REVISI_ID3 bagian 3.4, acuan verifikasi/id3_mini.json). Tes memastikan setiap
// baris di sini sama persis dengan baris yang sama di data asli.

import { FITUR } from '../data/muat.js';
import { latihId3, simpulDariJalur } from '../analisis.js';
import * as id3 from '../metode/id3.js';

// Opsi pohon untuk data kecil: tanpa batas sampel minimum (12 baris < 20).
export const OPSI_MINI = { maksKedalaman: 2, minSampel: 1 };

//  #  kode match       id  pemain            skor  rating   bola      tepat   mode      label
const TABEL = [
  [1, 'M-2026-000023', 1, 'garuda_striker', '2-4', 'SETARA', 'IMBANG', 'KURANG', 'RANKED', 'TIDAK'],
  [2, 'M-2026-000023', 46, 'reza_bicycle', '4-2', 'SETARA', 'IMBANG', 'LEBIH', 'RANKED', 'MENANG'],
  [3, 'M-2026-000024', 1, 'garuda_striker', '2-0', 'SETARA', 'IMBANG', 'LEBIH', 'FRIENDLY', 'MENANG'],
  [4, 'M-2026-000024', 46, 'reza_bicycle', '0-2', 'SETARA', 'IMBANG', 'KURANG', 'FRIENDLY', 'TIDAK'],
  [5, 'M-2026-000025', 1, 'garuda_striker', '4-1', 'SETARA', 'DOMINAN', 'LEBIH', 'RANKED', 'MENANG'],
  [6, 'M-2026-000025', 13, 'sinta_assist', '1-4', 'SETARA', 'TERTEKAN', 'KURANG', 'RANKED', 'TIDAK'],
  [7, 'M-2026-000026', 27, 'intan_chip', '2-2', 'SETARA', 'TERTEKAN', 'SAMA', 'RANKED', 'TIDAK'],
  [8, 'M-2026-000026', 46, 'reza_bicycle', '2-2', 'SETARA', 'DOMINAN', 'SAMA', 'RANKED', 'TIDAK'],
  [9, 'M-2026-000029', 18, 'eko_bek_tengah', '3-2', 'KALAH', 'IMBANG', 'LEBIH', 'RANKED', 'MENANG'],
  [10, 'M-2026-000029', 24, 'rani_through', '2-3', 'UNGGUL', 'IMBANG', 'KURANG', 'RANKED', 'TIDAK'],
  [11, 'M-2026-000030', 17, 'lina_crossing', '3-0', 'SETARA', 'IMBANG', 'LEBIH', 'RANKED', 'MENANG'],
  [12, 'M-2026-000030', 20, 'tiara_wingback', '0-3', 'SETARA', 'IMBANG', 'KURANG', 'RANKED', 'TIDAK'],
];

export const BARIS_MINI = TABEL.map(([no, kode, idPemain, pemain, skor, keunggulan_rating, penguasaan_bola, tepat_sasaran, mode, label]) => ({
  no, kode, idPemain, pemain, skor, keunggulan_rating, penguasaan_bola, tepat_sasaran, mode, label,
}));

// Hanya 4 fitur + label (bentuk yang diterima POST /api/id3/latih).
export const barisLatihMini = () =>
  BARIS_MINI.map((b) => ({ ...Object.fromEntries(FITUR.map((f) => [f, b[f]])), label: b.label }));

export const SOROTAN_MINI = {
  baris: [9, 10],
  teks: 'Baris 9 adalah underdog (rating KALAH) yang tetap menang karena tembakannya lebih akurat. '
    + 'Baris 10 kebalikannya: skuad lebih mahal (UNGGUL), tetapi tembakannya kalah akurat, jadi tidak menang.',
};

// Preset tantangan Playground selain P1 (P1 ada di kasus.js karena punya angka harapan sendiri).
// "Semua seri": tidak ada yang menang, jadi entropy 0 dan pohonnya hanya satu daun TIDAK.
export const barisSemuaSeri = () => barisLatihMini().map((b) => ({ ...b, label: 'TIDAK' }));
export const presetPlayground = () => ({
  contoh: {
    judul: 'Reset ke contoh',
    cerita: 'Kembali ke 12 baris contoh, sama seperti di halaman Entropy & Gain.',
    baris: barisLatihMini(),
  },
  semuaSeri: {
    judul: 'Semua seri',
    cerita: 'Bagaimana kalau tidak ada yang pernah menang? Semua baris diberi label TIDAK.',
    perhatikan: 'Keranjangnya tinggal satu warna, jadi entropy (tingkat kebingungan) = 0. Tidak ada yang perlu ditanyakan. Pohonnya hanya satu daun: TIDAK.',
    baris: barisSemuaSeri(),
  },
});

// Kurva H(p) untuk kartu "Entropy 0 = pasti, 1 = lempar koin": p = bagian MENANG, 0 sampai 1.
export function kurvaEntropy(langkah = 100) {
  return Array.from({ length: langkah + 1 }, (_, k) => ({
    p: k / langkah,
    H: id3.entropyDariDistribusi({ MENANG: k, TIDAK: langkah - k }),
  }));
}

let cache = null;
export function analisisMini() {
  if (cache) return cache;
  const hasil = latihId3(barisLatihMini(), OPSI_MINI);
  const cabangAkar = hasil.pohon.jenis === 'cabang' ? hasil.pohon.cabang : [];
  cache = {
    baris: BARIS_MINI,
    opsi: OPSI_MINI,
    n: hasil.n,
    distribusi: hasil.distribusi,
    entropy: hasil.entropy,
    gain: hasil.gainAkar,
    urutanGain: hasil.urutanGain,
    akar: hasil.akar,
    semuaCabangMurni: cabangAkar.every((c) => c.simpul.n === 0 || c.simpul.entropy === 0),
    pohon: hasil.pohon,
    aturan: hasil.aturan,
    statistik: hasil.statistik,
    langkahPohon: hasil.langkah,
    sorotan: SOROTAN_MINI,
    kurvaEntropy: kurvaEntropy(),
    preset: presetPlayground(),
  };
  return cache;
}

// Nilai gain satu atribut di contoh mini (dipakai kasus M1/M2).
export const gainMini = (atribut) => analisisMini().gain.find((g) => g.atribut === atribut);
export const simpulMini = (jalur) => simpulDariJalur(analisisMini().pohon, jalur);
export const entropyMini = () => id3.entropy(barisLatihMini());
