// Dua belas kasus contoh ID3 (PRD_REVISI_ID3 bagian 5).
// Satu sumber untuk web (GET /api/kasus), langkah perhitungan, tes (test/kasus.test.js), dan laporan.
//
// Setiap kasus punya:
//   terapkan → input yang diisi otomatis di web saat tombol "Terapkan" ditekan
//   harapan  → angka "Hasil yang diharapkan" dari PRD dengan banyak desimal yang tertulis di sana.
//              `ambil` menghitung nilai yang sama dari backend memakai input `terapkan`, jadi tes
//              sekaligus memastikan tombol Terapkan di web menghasilkan angka itu.
// Fungsi `ambil` tidak ikut terkirim ke web; yang dikirim hanya angka hasilnya.

import {
  analisisId3, latihId3, pohonDengan, simpulDariJalur, telusurMatch, PILIHAN_POHON,
} from '../analisis.js';
import { evaluasiAturan } from '../metode/id3.js';
import { bagiData } from '../data/muat.js';
import { barisLatihMini, gainMini, OPSI_MINI } from './mini.js';
import { angka } from '../format.js';

// ---------- input bersama ----------
// P1 "Dunia pay-to-win": semua baris MENANG diberi rating UNGGUL, semua TIDAK diberi KALAH,
// lalu baris 3 diubah tepat_sasaran LEBIH → SAMA (supaya tepat_sasaran tidak lagi pemisah sempurna).
export function barisPayToWin() {
  return barisLatihMini().map((b, i) => ({
    ...b,
    keunggulan_rating: b.label === 'MENANG' ? 'UNGGUL' : 'KALAH',
    tepat_sasaran: i === 2 ? 'SAMA' : b.tepat_sasaran,
  }));
}

const gainDari = (hasil, atribut) => hasil.gainAkar.find((g) => g.atribut === atribut).gain;
const playground = (t) => latihId3(t.baris, { maksKedalaman: t.maksKedalaman, minSampel: t.minSampel });

const simpulAsli = (t) => simpulDariJalur(pohonDengan(PILIHAN_POHON[t.pohon ?? 'kedalaman2']), t.simpul);
const gainSimpul = (t, atribut) => simpulAsli(t).rincianGain.find((g) => g.atribut === atribut).gain;

const aturanAsli = (t) => {
  const id = t.aturan.map(([a, v]) => `${a}=${v}`).join('/');
  return analisisId3().evaluasiAturan.find((a) => a.id === id);
};

const evaluasiPohon = (jenis) => {
  const pohon = pohonDengan(PILIHAN_POHON[jenis]);
  const ev = evaluasiAturan(pohon, bagiData().uji);
  const benar = ev.reduce((s, a) => s + a.ujiBenar, 0);
  const n = ev.reduce((s, a) => s + a.ujiN, 0);
  return { daun: ev.length, akurasi: benar / n };
};

const telusur = (t) => telusurMatch(t.kode, t.idPemain);
const yaTidak = (x) => (x ? 'ya' : 'tidak');

// Harapan standar untuk kasus telusur T1–T4.
function harapanTelusur(h) {
  return [
    { label: 'Pemain', nilai: h.pemain, ambil: (t) => telusur(t).pemain },
    { label: 'Lawan', nilai: h.lawan, ambil: (t) => telusur(t).lawan },
    { label: 'Skor', nilai: h.skor, ambil: (t) => telusur(t).skor },
    { label: 'Selisih rating', nilai: h.selisih, desimal: 2, ambil: (t) => telusur(t).mentah.selisih_rating },
    { label: 'Keunggulan rating', nilai: h.rating, ambil: (t) => telusur(t).fitur.keunggulan_rating },
    { label: 'Penguasaan bola (%)', nilai: h.bola, desimal: 0, ambil: (t) => telusur(t).mentah.penguasaan_bola },
    { label: 'Penguasaan bola', nilai: h.kategoriBola, ambil: (t) => telusur(t).fitur.penguasaan_bola },
    { label: 'Tepat sasaran', nilai: h.tepat, ambil: (t) => `${telusur(t).mentah.tepat_sasaran} vs ${telusur(t).mentah.tepat_lawan}` },
    { label: 'Kategori tepat sasaran', nilai: h.kategoriTepat, ambil: (t) => telusur(t).fitur.tepat_sasaran },
    { label: 'Mode', nilai: h.mode, ambil: (t) => telusur(t).fitur.mode },
    { label: 'Prediksi', nilai: h.prediksi, ambil: (t) => telusur(t).prediksi },
    { label: 'Hasil asli', nilai: h.hasil, ambil: (t) => telusur(t).hasil },
    { label: 'Prediksi benar', nilai: h.benar, ambil: (t) => yaTidak(telusur(t).benar) },
    { label: 'Jenis', nilai: h.jenis, ambil: (t) => telusur(t).jenis },
  ];
}

// ======================================================================
export const KASUS = [
  // ------------------------------------------------------------- 03 Entropy & Gain
  {
    id: 'M1', halaman: '03', path: '/entropy', judul: 'Satu pertanyaan cukup',
    cerita: 'Kita hanya bertanya satu hal pada 12 baris contoh: "tembakan tepat sasaranmu lebih banyak?" Masih bingungkah kita menebak pemenangnya?',
    terapkan: { contoh: 'mini', atribut: 'tepat_sasaran' },
    perhatikan: 'LEBIH 5/0, KURANG 0/5, SAMA 0/2. Setiap keranjang tinggal satu warna. Sisa kebingungannya 0, jadi gain (kebingungan yang hilang) sama dengan seluruh kebingungan awal.',
    kataKunci: 'mini tepat sasaran murni gain',
    harapan: [
      { label: 'Entropy awal', nilai: 0.9799, desimal: 4, ambil: () => gainMini('tepat_sasaran').hInduk },
      { label: 'Sisa entropy', nilai: 0, desimal: 4, ambil: (t) => gainMini(t.atribut).sisa },
      { label: 'Gain', nilai: 0.9799, desimal: 4, ambil: (t) => gainMini(t.atribut).gain },
      { label: 'Semua cabang murni', nilai: 'ya', ambil: (t) => yaTidak(gainMini(t.atribut).rincian.every((r) => r.n === 0 || r.H === 0)) },
    ],
  },
  {
    id: 'M2', halaman: '03', path: '/entropy', judul: 'Pertanyaan yang tidak berguna',
    cerita: 'Sekarang tanyakan "mode apa?" pada 12 baris yang sama. Apakah tebakan kita jadi lebih mudah?',
    terapkan: { contoh: 'mini', atribut: 'mode' },
    perhatikan: 'Keranjang RANKED dan FRIENDLY masih tercampur, hampir sama seperti sebelum bertanya. Kebingungannya nyaris tidak berkurang.',
    kataKunci: 'mini mode tidak berguna gain kecil',
    harapan: [
      { label: 'Sisa entropy', nilai: 0.9758, desimal: 4, ambil: (t) => gainMini(t.atribut).sisa },
      { label: 'Gain', nilai: 0.0041, desimal: 4, ambil: (t) => gainMini(t.atribut).gain },
    ],
  },

  // ------------------------------------------------------------- 04 Playground
  {
    id: 'P1', halaman: '04', path: '/playground', judul: 'Dunia pay-to-win',
    cerita: 'Bayangkan dunia tempat skuad termahal selalu menang. Datanya diubah begitu. Apakah ID3 ikut berubah pikiran?',
    terapkan: {
      perubahan: [
        'keunggulan_rating = UNGGUL untuk semua baris MENANG',
        'keunggulan_rating = KALAH untuk semua baris TIDAK',
        'baris 3: tepat_sasaran LEBIH → SAMA',
      ],
      baris: barisPayToWin(),
      maksKedalaman: OPSI_MINI.maksKedalaman,
      minSampel: OPSI_MINI.minSampel,
    },
    perhatikan: 'Pertanyaan pertama (akar) pindah ke keunggulan rating. Tembakan masih membantu, tetapi tidak lagi sempurna karena baris 3 diubah.',
    pesan: 'ID3 mengikuti data, bukan pendapat kita. Di data asli FIFA Arena, rating skuad hampir tidak berpengaruh (gain 0,0104).',
    kataKunci: 'pay to win rating mahal playground ubah data',
    harapan: [
      { label: 'Akar', nilai: 'keunggulan_rating', ambil: (t) => playground(t).akar },
      { label: 'Gain keunggulan_rating', nilai: 0.9799, desimal: 4, ambil: (t) => gainDari(playground(t), 'keunggulan_rating') },
      { label: 'Gain tepat_sasaran', nilai: 0.7503, desimal: 4, ambil: (t) => gainDari(playground(t), 'tepat_sasaran') },
      { label: 'Gain penguasaan_bola', nilai: 0.1465, desimal: 4, ambil: (t) => gainDari(playground(t), 'penguasaan_bola') },
      { label: 'Gain mode', nilai: 0.0041, desimal: 4, ambil: (t) => gainDari(playground(t), 'mode') },
    ],
  },

  // ------------------------------------------------------------- 05 Pohon dari data asli
  {
    id: 'D1', halaman: '05', path: '/pohon', judul: 'Kenapa tembakan jadi akar?',
    cerita: 'Langkah pertama di data asli: dari 4 pertanyaan, mana yang paling banyak mengurangi kebingungan di 752 baris latih?',
    terapkan: { pohon: 'kedalaman2', simpul: [] },
    perhatikan: 'Gain (kebingungan yang hilang) dari pertanyaan tembakan hampir 5 kali pertanyaan bola. Pertanyaan "skuad lebih mahal?" hampir nol.',
    kataKunci: 'akar gain tembakan rating pay to win',
    harapan: [
      { label: 'Entropy akar', nilai: 0.9816, desimal: 4, ambil: (t) => simpulAsli(t).entropy },
      { label: 'Gain tepat_sasaran', nilai: 0.2928, desimal: 4, ambil: (t) => gainSimpul(t, 'tepat_sasaran') },
      { label: 'Gain penguasaan_bola', nilai: 0.0637, desimal: 4, ambil: (t) => gainSimpul(t, 'penguasaan_bola') },
      { label: 'Gain keunggulan_rating', nilai: 0.0104, desimal: 4, ambil: (t) => gainSimpul(t, 'keunggulan_rating') },
      { label: 'Gain mode', nilai: 0.0004, desimal: 4, ambil: (t) => gainSimpul(t, 'mode') },
      { label: 'Akar', nilai: 'tepat_sasaran', ambil: (t) => simpulAsli(t).atribut },
    ],
  },
  {
    id: 'D2', halaman: '05', path: '/pohon', judul: 'Cabang LEBIH',
    cerita: 'Untuk pemain yang tembakannya lebih akurat, apa pertanyaan berikutnya?',
    terapkan: { pohon: 'kedalaman2', simpul: [['tepat_sasaran', 'LEBIH']] },
    perhatikan: 'Keranjangnya masih tercampur (240 menang, 80 tidak), jadi ID3 bertanya lagi. Pertanyaan penguasaan bola memberi gain terbesar.',
    kataKunci: 'cabang lebih level 2 penguasaan bola',
    harapan: [
      { label: 'n', nilai: 320, desimal: 0, ambil: (t) => simpulAsli(t).n },
      { label: 'MENANG', nilai: 240, desimal: 0, ambil: (t) => simpulAsli(t).distribusi.MENANG },
      { label: 'TIDAK', nilai: 80, desimal: 0, ambil: (t) => simpulAsli(t).distribusi.TIDAK },
      { label: 'H', nilai: 0.8113, desimal: 4, ambil: (t) => simpulAsli(t).entropy },
      { label: 'Gain penguasaan_bola', nilai: 0.0293, desimal: 4, ambil: (t) => gainSimpul(t, 'penguasaan_bola') },
      { label: 'Atribut dipilih', nilai: 'penguasaan_bola', ambil: (t) => simpulAsli(t).atribut },
    ],
  },
  {
    id: 'D3', halaman: '05', path: '/pohon', judul: 'Kedalaman 1 vs 2',
    cerita: 'Pohon kedalaman 2 (boleh bertanya dua kali) punya 9 aturan. Kedalaman 1 hanya 3. Apakah yang lebih banyak bertanya lebih tepat?',
    terapkan: { pohon: ['kedalaman1', 'kedalaman2'] },
    perhatikan: 'Akurasi uji (ketepatan di data ujian) persis sama. Pertanyaan kedua tidak mengubah tebakan mana pun. Ia hanya menambah keterangan seberapa yakin.',
    kataKunci: 'kedalaman 1 2 toggle akurasi sama keyakinan',
    harapan: [
      { label: 'Daun kedalaman 1', nilai: 3, desimal: 0, ambil: () => evaluasiPohon('kedalaman1').daun },
      { label: 'Daun kedalaman 2', nilai: 9, desimal: 0, ambil: () => evaluasiPohon('kedalaman2').daun },
      { label: 'Akurasi uji kedalaman 1', nilai: 78.87, desimal: 2, satuan: '%', ambil: () => evaluasiPohon('kedalaman1').akurasi * 100 },
      { label: 'Akurasi uji kedalaman 2', nilai: 78.87, desimal: 2, satuan: '%', ambil: () => evaluasiPohon('kedalaman2').akurasi * 100 },
      { label: 'Prediksi uji yang berbeda', nilai: 0, desimal: 0, ambil: () => analisisId3().pembanding.kedalaman1.prediksiUjiBerbeda },
    ],
  },

  // ------------------------------------------------------------- 06 Aturan & Telusur
  {
    id: 'R1', halaman: '06', path: '/aturan', judul: 'Aturan paling yakin',
    cerita: 'Tembakanmu kalah akurat dan bola dikuasai lawan. Seberapa yakin ID3 bahwa kamu tidak menang?',
    terapkan: { aturan: [['tepat_sasaran', 'KURANG'], ['penguasaan_bola', 'TERTEKAN']] },
    perhatikan: 'Hanya 3 dari 124 baris latih yang menang. Di data uji November pun, aturan ini benar 54 dari 57 kali.',
    kataKunci: 'aturan paling yakin kurang tertekan',
    harapan: [
      { label: 'Kelas', nilai: 'TIDAK', ambil: (t) => aturanAsli(t).kelas },
      { label: 'Latih (TIDAK/n)', nilai: '121/124', ambil: (t) => `${aturanAsli(t).latihTidak}/${aturanAsli(t).latihN}` },
      { label: 'Keyakinan latih', nilai: 97.6, desimal: 1, satuan: '%', ambil: (t) => aturanAsli(t).keyakinanLatih * 100 },
      { label: 'Uji (benar/n)', nilai: '54/57', ambil: (t) => `${aturanAsli(t).ujiBenar}/${aturanAsli(t).ujiN}` },
      { label: 'Akurasi uji', nilai: 94.7, desimal: 1, satuan: '%', ambil: (t) => aturanAsli(t).akurasiUji * 100 },
    ],
  },
  {
    id: 'R2', halaman: '06', path: '/aturan', judul: 'Aturan paling ragu',
    cerita: 'Tembakan sama banyak, tetapi kamu menguasai bola. ID3 menebak TIDAK. Seberapa yakin?',
    terapkan: { aturan: [['tepat_sasaran', 'SAMA'], ['penguasaan_bola', 'DOMINAN']] },
    perhatikan: '19 TIDAK lawan 18 MENANG. Hampir seperti lempar koin. Tebakannya TIDAK hanya karena unggul satu baris.',
    kataKunci: 'aturan paling ragu sama dominan',
    harapan: [
      { label: 'Kelas', nilai: 'TIDAK', ambil: (t) => aturanAsli(t).kelas },
      { label: 'Latih (TIDAK/n)', nilai: '19/37', ambil: (t) => `${aturanAsli(t).latihTidak}/${aturanAsli(t).latihN}` },
      { label: 'Keyakinan latih', nilai: 51.4, desimal: 1, satuan: '%', ambil: (t) => aturanAsli(t).keyakinanLatih * 100 },
      { label: 'Uji (benar/n)', nilai: '13/22', ambil: (t) => `${aturanAsli(t).ujiBenar}/${aturanAsli(t).ujiN}` },
      { label: 'Akurasi uji', nilai: 59.1, desimal: 1, satuan: '%', ambil: (t) => aturanAsli(t).akurasiUji * 100 },
    ],
  },
  {
    id: 'T1', halaman: '06', path: '/aturan', judul: 'Underdog menang',
    cerita: 'mira_nutmeg memakai skuad lebih murah melawan rizky_pressing. Apa tebakan ID3?',
    terapkan: { kode: 'M-2026-000377', idPemain: 29 },
    perhatikan: 'ID3 sama sekali tidak bertanya soal rating. Tembakan 5 lawan 4 sudah cukup untuk menebak MENANG.',
    kataKunci: 'underdog menang telusur mira_nutmeg rizky_pressing',
    harapan: harapanTelusur({
      pemain: 'mira_nutmeg', lawan: 'rizky_pressing', skor: '2-0', selisih: -3.64, rating: 'KALAH', bola: 55, kategoriBola: 'DOMINAN',
      tepat: '5 vs 4', kategoriTepat: 'LEBIH', mode: 'RANKED', prediksi: 'MENANG', hasil: 'MENANG', benar: 'ya', jenis: 'TP',
    }),
  },
  {
    id: 'T2', halaman: '06', path: '/aturan', judul: 'Skuad mahal kalah',
    cerita: 'Pertandingan yang sama, dilihat dari sisi rizky_pressing. Skuadnya lebih mahal, tetapi kalah 0-2.',
    terapkan: { kode: 'M-2026-000377', idPemain: 16 },
    perhatikan: 'Skuad lebih mahal (UNGGUL) tidak menolong. Tembakannya kalah akurat dan bola dikuasai lawan, jadi tebakannya TIDAK.',
    kataKunci: 'skuad mahal kalah telusur rizky_pressing',
    harapan: harapanTelusur({
      pemain: 'rizky_pressing', lawan: 'mira_nutmeg', skor: '0-2', selisih: 3.64, rating: 'UNGGUL', bola: 45, kategoriBola: 'TERTEKAN',
      tepat: '4 vs 5', kategoriTepat: 'KURANG', mode: 'RANKED', prediksi: 'TIDAK', hasil: 'KALAH', benar: 'ya', jenis: 'TN',
    }),
  },
  {
    id: 'T3', halaman: '06', path: '/aturan', judul: 'Salah: unggul tembakan tapi seri',
    cerita: 'mira_nutmeg melawan sultan_bima, yang skuadnya jauh lebih mahal. Tembakan mira lebih akurat, tetapi skornya 3-3.',
    terapkan: { kode: 'M-2026-000379', idPemain: 29 },
    perhatikan: 'Tebakannya MENANG, ternyata SERI. Ini contoh FP (tebakan menang yang salah). Dari 35 FP, 21 seperti ini: unggul tembakan sering berakhir seri, bukan kalah.',
    kataKunci: 'salah seri fp sultan_bima mira_nutmeg',
    harapan: harapanTelusur({
      pemain: 'mira_nutmeg', lawan: 'sultan_bima', skor: '3-3', selisih: -13.17, rating: 'KALAH', bola: 58, kategoriBola: 'DOMINAN',
      tepat: '7 vs 6', kategoriTepat: 'LEBIH', mode: 'FRIENDLY', prediksi: 'MENANG', hasil: 'SERI', benar: 'tidak', jenis: 'FP',
    }),
  },
  {
    id: 'T4', halaman: '06', path: '/aturan', judul: 'Salah: menang tipis',
    cerita: 'mira_nutmeg melawan andre_offside. Tembakan sama banyak, bola imbang, dan mira menang 1-0.',
    terapkan: { kode: 'M-2026-000380', idPemain: 29 },
    perhatikan: 'Tembakan SAMA dan bola IMBANG jatuh ke aturan TIDAK yang ragu (55,3%). Satu gol tipis membuat tebakan meleset. Ini FN (kemenangan yang tidak tertebak).',
    kataKunci: 'salah menang tipis fn andre_offside',
    harapan: harapanTelusur({
      pemain: 'mira_nutmeg', lawan: 'andre_offside', skor: '1-0', selisih: -1.09, rating: 'SETARA', bola: 53, kategoriBola: 'IMBANG',
      tepat: '3 vs 3', kategoriTepat: 'SAMA', mode: 'RANKED', prediksi: 'TIDAK', hasil: 'MENANG', benar: 'tidak', jenis: 'FN',
    }),
  },
];

// ---------- angka hasil + format tampilan ----------
function teksNilai(nilai, item) {
  if (typeof nilai === 'number') return `${angka(nilai, item.desimal ?? 4)}${item.satuan ?? ''}`;
  return String(nilai);
}

// Cocok bila selisihnya tidak lebih dari setengah digit terakhir yang tertulis di PRD.
export function cocok(nilai, item) {
  if (typeof item.nilai === 'number') {
    const toleransi = 0.5 * 10 ** -(item.desimal ?? 4) + 1e-9;
    return typeof nilai === 'number' && Math.abs(nilai - item.nilai) <= toleransi;
  }
  return nilai === item.nilai;
}

function hitungItem(item, terapkan) {
  const nilai = item.ambil(terapkan);
  return { label: item.label, nilai, teks: teksNilai(nilai, item), harapan: item.nilai, cocok: cocok(nilai, item) };
}

// Bentuk siap kirim (tanpa fungsi). `hasil` = angka backend; `harapan` = angka PRD.
let cache = null;
export function daftarKasus() {
  if (cache) return cache;
  cache = KASUS.map(({ harapan, ...k }) => ({ ...k, hasil: harapan.map((h) => hitungItem(h, k.terapkan)) }));
  return cache;
}

export const cariKasus = (id) => daftarKasus().find((k) => k.id === id) ?? null;
