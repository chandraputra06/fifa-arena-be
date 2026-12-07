// Merangkai data + ID3 menjadi hasil siap pakai (dipakai API, CLI, ekspor, kasus, dan tes).
// Semua perhitungan ada di backend; web hanya menampilkan hasil dari sini.

import {
  tabelMatch, tabelPemain, bagiData, nilaiFitur,
  FITUR, FITUR_SEBELUM_MATCH, KELAS, BATAS_LATIH,
  kategoriKeunggulan, kategoriPenguasaan, kategoriTepat,
} from './data/muat.js';
import * as id3 from './metode/id3.js';
import { metrik } from './metode/evaluasi.js';
import { angka } from './format.js';

// ---------------------------------------------------------------- pengaturan
export const OPSI_ID3 = { maksKedalaman: 2, minSampel: 20 };
export const OPSI_ID3_PENUH = { maksKedalaman: Infinity, minSampel: 0 };
// Pilihan pohon yang bisa di-toggle di web (halaman Pohon dari Data Asli).
export const PILIHAN_POHON = {
  kedalaman1: { maksKedalaman: 1, minSampel: 20 },
  kedalaman2: OPSI_ID3,
  penuh: OPSI_ID3_PENUH,
};

// Aturan diskretisasi (PRD.md bagian 4), ditulis untuk manusia.
export const DISKRETISASI = [
  {
    fitur: 'keunggulan_rating',
    pertanyaan: 'Skuadmu lebih mahal?',
    sumber: 'selisih rating skuad = rata-rata rating semua kartu pemain − milik lawan',
    nilai: [
      { nilai: 'UNGGUL', syarat: 'selisih > +2' },
      { nilai: 'SETARA', syarat: '−2 ≤ selisih ≤ +2' },
      { nilai: 'KALAH', syarat: 'selisih < −2' },
    ],
  },
  {
    fitur: 'penguasaan_bola',
    pertanyaan: 'Kamu menguasai bola?',
    sumber: 'persentase penguasaan bola di match itu (0–100)',
    nilai: [
      { nilai: 'DOMINAN', syarat: 'penguasaan ≥ 55%' },
      { nilai: 'IMBANG', syarat: '45% < penguasaan < 55%' },
      { nilai: 'TERTEKAN', syarat: 'penguasaan ≤ 45%' },
    ],
  },
  {
    fitur: 'tepat_sasaran',
    pertanyaan: 'Tembakan tepat sasaranmu lebih banyak?',
    sumber: 'tembakan tepat sasaran milik sendiri dibanding milik lawan',
    nilai: [
      { nilai: 'LEBIH', syarat: 'milik sendiri > lawan' },
      { nilai: 'SAMA', syarat: 'milik sendiri = lawan' },
      { nilai: 'KURANG', syarat: 'milik sendiri < lawan' },
    ],
  },
  {
    fitur: 'mode',
    pertanyaan: 'Mode apa?',
    sumber: 'mode pertandingan, dipakai apa adanya',
    nilai: [
      { nilai: 'RANKED', syarat: 'mode = RANKED' },
      { nilai: 'FRIENDLY', syarat: 'mode = FRIENDLY' },
      { nilai: 'TURNAMEN', syarat: 'mode = TURNAMEN' },
    ],
  },
];
export const LABEL = { nilai: KELAS, syarat: 'MENANG bila hasil = MENANG; SERI dan KALAH digabung menjadi TIDAK' };

// Potongan kalimat untuk membaca aturan dalam bahasa manusia.
const FRASA = {
  tepat_sasaran: {
    LEBIH: 'tembakan tepat sasaranmu lebih banyak dari lawan',
    SAMA: 'tembakan tepat sasaranmu sama dengan lawan',
    KURANG: 'tembakan tepat sasaranmu lebih sedikit dari lawan',
  },
  penguasaan_bola: {
    DOMINAN: 'kamu menguasai bola',
    IMBANG: 'penguasaan bola imbang',
    TERTEKAN: 'kamu lebih banyak ditekan',
  },
  keunggulan_rating: {
    UNGGUL: 'skuadmu lebih mahal',
    SETARA: 'rating skuad kalian setara',
    KALAH: 'skuad lawan lebih mahal',
  },
  mode: { RANKED: 'mainnya di mode RANKED', FRIENDLY: 'mainnya di mode FRIENDLY', TURNAMEN: 'mainnya di mode TURNAMEN' },
};

// Tujuh langkah perjalanan belajar ID3 di web (PRD_REVISI_ID3 bagian 4).
export const PERJALANAN = [
  { nomor: '01', path: '/', judul: 'Beranda', ringkas: 'Satu pertanyaan untuk menebak pemenang: kamu pilih yang mana?' },
  { nomor: '02', path: '/data', judul: 'Kasus & Data', ringkas: 'Dari 544 pertandingan menjadi 1.088 baris berisi 4 pertanyaan.' },
  { nomor: '03', path: '/entropy', judul: 'Entropy & Gain', ringkas: 'Belajar ID3 dengan 12 baris: kebingungan dan informasi.' },
  { nomor: '04', path: '/playground', judul: 'Playground ID3', ringkas: 'Ubah datanya sendiri dan lihat pohonnya ikut berubah.' },
  { nomor: '05', path: '/pohon', judul: 'Pohon dari Data Asli', ringkas: 'Pohon dari 752 baris latih tumbuh langkah demi langkah.' },
  { nomor: '06', path: '/aturan', judul: 'Aturan & Telusur', ringkas: '9 aturan, lalu telusuri pertandingan nyata sampai ke daun.' },
  { nomor: '07', path: '/evaluasi', judul: 'Evaluasi & Insight', ringkas: 'Seberapa akurat, kapan salah, dan apa artinya untuk FIFA Arena.' },
];

// ---------------------------------------------------------------- utilitas
// Hasil tanpa parameter dihitung sekali (data CSV tidak berubah selama proses berjalan).
const cache = new Map();
const sekali = (kunci, fn) => {
  if (!cache.has(kunci)) cache.set(kunci, fn());
  return cache.get(kunci);
};

const nf = (fitur = FITUR) => sekali(`nf:${fitur.join(',')}`, () => nilaiFitur(tabelMatch(), fitur));
export const nilaiResmi = () => nf(FITUR);

export function pohonDengan(opsi, fitur = FITUR) {
  const kunci = `pohon:${fitur.join(',')}:${opsi.maksKedalaman}:${opsi.minSampel}`;
  return sekali(kunci, () => id3.bangunPohon(bagiData().latih, fitur, { ...opsi, nilaiFitur: nf(fitur) }));
}
export const pohonUtama = () => pohonDengan(OPSI_ID3);

const namaPemain = () => sekali('nama', () => new Map(tabelPemain().map((p) => [p.id, p.username])));
export const username = (id) => namaPemain().get(id) ?? `#${id}`;

const menang = (arr) => arr.filter((b) => b.label === 'MENANG').length;
export function ringkasSplit() {
  const { latih, uji } = bagiData();
  return {
    latih: latih.length, uji: uji.length,
    latihMenang: menang(latih), ujiMenang: menang(uji),
    batas: BATAS_LATIH,
    keterangan: `latih: tanggal < ${BATAS_LATIH} (September–Oktober); uji: tanggal ≥ ${BATAS_LATIH} (November)`,
  };
}

const urutWaktu = (a, b) =>
  a.waktu_mulai.localeCompare(b.waktu_mulai) || a.kode_match.localeCompare(b.kode_match) || a.id_pemain - b.id_pemain;

export const fiturDari = (b) => Object.fromEntries(FITUR.map((f) => [f, b[f]]));

// Satu baris match dalam bentuk ringkas untuk ditampilkan.
export function ringkasBaris(b) {
  return {
    kode: b.kode_match,
    waktu: b.waktu_mulai,
    bagian: b.bagian,
    idPemain: b.id_pemain,
    pemain: username(b.id_pemain),
    idLawan: b.id_lawan,
    lawan: username(b.id_lawan),
    skor: `${b.mentah.skor}-${b.mentah.skor_lawan}`,
    hasil: b.hasil,
    label: b.label,
    mentah: b.mentah,
    fitur: fiturDari(b),
  };
}

// Simpul dari jalur [[atribut, nilai], ...]; null bila jalur tidak ada di pohon.
export function simpulDariJalur(pohon, jalur = []) {
  let s = pohon;
  for (const [atribut, nilai] of jalur) {
    if (s.jenis !== 'cabang' || s.atribut !== atribut) return null;
    const c = s.cabang.find((cb) => cb.nilai === nilai);
    if (!c) return null;
    s = c.simpul;
  }
  return s;
}

const persen1 = (x) => `${angka(x * 100, 1)}%`;

// "Kalau tembakan tepat sasaranmu lebih banyak dari lawan dan kamu menguasai bola, kamu menang 85,5% kali."
export function kalimatAturan(syarat, kelas, distribusi) {
  const n = (distribusi.MENANG ?? 0) + (distribusi.TIDAK ?? 0);
  const bagian = syarat.map((s) => FRASA[s.atribut]?.[s.nilai] ?? `${s.atribut} = ${s.nilai}`);
  const kalau = bagian.length > 1 ? `${bagian.slice(0, -1).join(', ')} dan ${bagian.at(-1)}` : bagian[0] ?? 'apa pun kondisinya';
  if (n === 0) return `Kalau ${kalau}, belum ada data latih; ID3 memakai kelas mayoritas induk (${kelas}).`;
  const k = distribusi[kelas] / n;
  return kelas === 'MENANG'
    ? `Kalau ${kalau}, kamu menang ${persen1(k)} kali (${distribusi.MENANG} dari ${n} di data latih).`
    : `Kalau ${kalau}, kamu tidak menang ${persen1(k)} kali (menang hanya ${distribusi.MENANG} dari ${n} di data latih).`;
}

// ---------------------------------------------------------------- analisis utama
function evaluasiPohon(pohon) {
  const { latih, uji } = bagiData();
  const daftarAturan = id3.aturan(pohon);
  return {
    aturan: daftarAturan,
    jumlahAturan: daftarAturan.length,
    statistik: id3.statistikPohon(pohon),
    latih: metrik(latih.map((b) => b.label), latih.map((b) => id3.prediksi(pohon, b))),
    uji: metrik(uji.map((b) => b.label), uji.map((b) => id3.prediksi(pohon, b))),
  };
}

const tulisOpsi = (o) => ({
  maksKedalaman: Number.isFinite(o.maksKedalaman) ? o.maksKedalaman : 'tanpa batas',
  minSampel: o.minSampel,
});

// Level 2 tidak mengubah kelas: bandingkan kelas tiap daun level 2 dengan kelas induknya (level 1).
function bandingKedalaman1() {
  const { uji } = bagiData();
  const k1 = pohonDengan(PILIHAN_POHON.kedalaman1);
  const k2 = pohonUtama();
  const ev = evaluasiPohon(k1);
  let kelasBerubah = 0;
  for (const c of k2.cabang) {
    if (c.simpul.jenis !== 'cabang') continue;
    for (const d of c.simpul.cabang) if (d.simpul.kelas !== c.simpul.kelas) kelasBerubah++;
  }
  return {
    jumlahAturan: ev.jumlahAturan,
    statistik: ev.statistik,
    uji: ev.uji,
    prediksiUjiBerbeda: uji.filter((b) => id3.prediksi(k1, b) !== id3.prediksi(k2, b)).length,
    daunLevel2BerubahKelas: kelasBerubah,
  };
}

// Daun pohon (urut kiri ke kanan).
const daunPohon = (s, hasil = []) => {
  if (s.jenis === 'daun') hasil.push(s);
  else for (const c of s.cabang) daunPohon(c.simpul, hasil);
  return hasil;
};
// Daun yang hanya dipelajari dari segelintir baris latih (untuk kotak "kenapa tidak pakai pohon terbesar").
export const BATAS_DAUN_KECIL = 10;

export function analisisId3() {
  return sekali('analisisId3', () => {
    const { uji } = bagiData();
    const pohon = pohonUtama();
    const utama = evaluasiPohon(pohon);
    const penuh = pohonDengan(OPSI_ID3_PENUH);
    const evPenuh = evaluasiPohon(penuh);
    const tanpa = evaluasiPohon(pohonDengan(OPSI_ID3, FITUR_SEBELUM_MATCH));
    const mayor = id3.mayoritas(id3.hitungDistribusi(bagiData().latih));
    const benarMayor = uji.filter((b) => b.label === mayor).length;

    const evAturan = id3.evaluasiAturan(pohon, uji).map((a) => ({
      ...a,
      kalimat: kalimatAturan(a.syarat, a.kelas, { MENANG: a.latihMenang, TIDAK: a.latihTidak }),
    }));

    return {
      fitur: FITUR,
      nilaiFitur: nf(),
      opsi: tulisOpsi(OPSI_ID3),
      split: ringkasSplit(),
      entropyAkar: pohon.entropy,
      distribusiAkar: pohon.distribusi,
      akar: pohon.atribut,
      gainAkar: pohon.rincianGain,
      level2: pohon.cabang.map(({ nilai, simpul: s }) => ({
        nilai,
        id: s.id,
        n: s.n,
        MENANG: s.distribusi.MENANG,
        TIDAK: s.distribusi.TIDAK,
        H: s.entropy,
        atribut: s.jenis === 'cabang' ? s.atribut : null,
        gain: s.rincianGain ?? [],
      })),
      pohon,
      ...utama,
      evaluasiAturan: evAturan,
      pembanding: {
        tebakMayoritas: { kelas: mayor, benar: benarMayor, akurasiUji: benarMayor / uji.length },
        kedalaman1: bandingKedalaman1(),
        pohonPenuh: {
          opsi: tulisOpsi(OPSI_ID3_PENUH),
          jumlahAturan: evPenuh.jumlahAturan,
          statistik: evPenuh.statistik,
          latih: evPenuh.latih,
          uji: evPenuh.uji,
          // daun dengan baris latih < 10: aturan yang dihafal dari segelintir pertandingan
          daunKecil: { batasBaris: BATAS_DAUN_KECIL, jumlah: daunPohon(penuh).filter((d) => d.n < BATAS_DAUN_KECIL).length },
          // selisih akurasi uji dengan pohon kedalaman 2, dinyatakan per 1.000 pertandingan
          selisihUjiPer1000: (evPenuh.uji.akurasi - utama.uji.akurasi) * 1000,
          tambahanBenarUji: (evPenuh.uji.TP + evPenuh.uji.TN) - (utama.uji.TP + utama.uji.TN),
        },
        tanpaStatistikMatch: { fitur: FITUR_SEBELUM_MATCH, jumlahAturan: tanpa.jumlahAturan, uji: tanpa.uji },
      },
    };
  });
}

// Pohon tumbuh bertahap dari data latih asli (untuk animasi).
export function pohonBertahap(opsi = OPSI_ID3) {
  const kunci = `bertahap:${opsi.maksKedalaman}:${opsi.minSampel}`;
  return sekali(kunci, () => {
    const { pohon, langkah } = id3.bangunPohonBertahap(bagiData().latih, { atribut: FITUR, nilaiFitur: nf(), ...opsi });
    return { opsi: tulisOpsi(opsi), statistik: id3.statistikPohon(pohon), jumlahLangkah: langkah.length, pohon, langkah };
  });
}

export function analisisKedalaman() {
  return sekali('kedalaman', () => {
    const { latih, uji } = bagiData();
    const kurva = id3.kurvaKedalaman(latih, uji, { atribut: FITUR, nilaiFitur: nf() });
    return {
      kurva,
      tafsiran: 'Setelah kedalaman 1, nilai latihan (akurasi latih) terus naik, tetapi nilai ujian (akurasi uji) tidak ikut naik. '
        + 'Pohon mulai menghafal soal latihan. Inilah overfitting (terlalu menghafal data latih). '
        + 'Kedalaman 2 dipilih karena aturannya tetap sedikit, dan setiap kondisi penguasaan bola punya tingkat yakin sendiri.',
    };
  });
}

// Prediksi satu kombinasi 4 fitur pada pohon kedalaman 2 (atau pilihan lain).
export function prediksiId3(input, jenis = 'kedalaman2') {
  const pohon = pohonDengan(PILIHAN_POHON[jenis] ?? OPSI_ID3);
  const t = id3.telusuri(pohon, input);
  return {
    input,
    pohon: jenis,
    kelas: t.kelas,
    keyakinan: t.daun.keyakinan,
    jalur: t.jalur,
    daun: t.daun,
    fiturDipakai: t.fiturDipakai,
    fiturDiabaikan: FITUR.filter((f) => !t.fiturDipakai.includes(f)),
    aturan: kalimatAturan(t.jalur.filter((j) => j.atribut).map((j) => ({ atribut: j.atribut, nilai: j.nilai })), t.kelas, t.daun.distribusi),
  };
}

// Jenis hasil prediksi: TP/TN/FP/FN (positif = MENANG).
const jenisHasil = (pred, label) =>
  (pred === 'MENANG' ? (label === 'MENANG' ? 'TP' : 'FP') : (label === 'MENANG' ? 'FN' : 'TN'));

// Telusur satu pertandingan nyata (dari sisi satu pemain).
export function telusurMatch(kode, idPemain) {
  const b = tabelMatch().find((x) => x.kode_match === kode && x.id_pemain === idPemain);
  if (!b) throw new RangeError(`Pertandingan ${kode} dengan pemain #${idPemain} tidak ada di data.`);
  const p = prediksiId3(fiturDari(b));
  return {
    ...ringkasBaris(b),
    prediksi: p.kelas,
    keyakinan: p.keyakinan,
    benar: p.kelas === b.label,
    jenis: jenisHasil(p.kelas, b.label),
    jalur: p.jalur,
    daun: p.daun,
    fiturDipakai: p.fiturDipakai,
    fiturDiabaikan: p.fiturDiabaikan,
    aturan: p.aturan,
  };
}

export function analisisGalatId3() {
  return sekali('galat', () => {
    const { latih, uji } = bagiData();
    const pohon = pohonUtama();
    const g = id3.analisisGalat(pohon, uji);
    const urut = (arr) => [...arr].sort(urutWaktu);
    const sel = { TP: [], TN: [], FP: [], FN: [] };
    for (const b of urut(uji)) {
      const pred = id3.prediksi(pohon, b);
      sel[jenisHasil(pred, b.label)].push({ ...ringkasBaris(b), prediksi: pred });
    }
    const bentuk = (k) => ({ jumlah: k.jumlah, komposisi: k.komposisi, contoh: urut(k.baris).slice(0, 5).map(ringkasBaris) });
    return {
      FP: bentuk(g.FP),
      FN: bentuk(g.FN),
      sel,
      seriLatih: latih.filter((b) => b.hasil === 'SERI').length,
      seriUji: uji.filter((b) => b.hasil === 'SERI').length,
      tafsiran: `Dari ${g.FP.jumlah} tebakan MENANG yang salah, ${g.FP.komposisi.SERI} ternyata SERI. `
        + 'Jadi pemain yang tembakannya lebih akurat jarang benar-benar kalah. Yang sering terjadi: hasilnya hanya seri.',
    };
  });
}

// ---------------------------------------------------------------- Playground
// baris: [{ keunggulan_rating, penguasaan_bola, tepat_sasaran, mode, label }] (sudah divalidasi).
export function latihId3(baris, { maksKedalaman = 2, minSampel = 1 } = {}) {
  const { pohon, langkah } = id3.bangunPohonBertahap(baris, { atribut: FITUR, nilaiFitur: nf(), maksKedalaman, minSampel });
  const gainAkar = FITUR.map((f) => id3.rinciGain(baris, f, nf()[f]));
  return {
    opsi: { maksKedalaman, minSampel },
    n: baris.length,
    distribusi: pohon.distribusi,
    entropy: pohon.entropy,
    gainAkar,
    urutanGain: [...gainAkar].sort((a, b) => b.gain - a.gain).map((g) => g.atribut),
    akar: pohon.jenis === 'cabang' ? pohon.atribut : null,
    pohon,
    aturan: id3.aturan(pohon).map((a) => ({ ...a, kalimat: kalimatAturan(a.syarat, a.kelas, simpulDariJalur(pohon, a.syarat.map((s) => [s.atribut, s.nilai])).distribusi) })),
    statistik: id3.statistikPohon(pohon),
    langkah,
  };
}

// ---------------------------------------------------------------- Kasus & Data
// Tabel lookup untuk slider "mentah → kategori" di web. Kategorinya dihitung oleh fungsi yang sama
// dengan yang membangun data (muat.js), jadi web tidak menyimpan aturan diskretisasi sendiri.
export function pratinjauDiskretisasi() {
  const deret = (awal, akhir, langkah) =>
    Array.from({ length: Math.round((akhir - awal) / langkah) + 1 }, (_, i) => Math.round((awal + i * langkah) * 100) / 100);
  return {
    keunggulan_rating: {
      satuan: 'poin rating',
      min: -15, maks: 15, langkah: 0.5,
      ambang: [-2, 2],
      titik: deret(-15, 15, 0.5).map((x) => ({ x, kategori: kategoriKeunggulan(x) })),
    },
    penguasaan_bola: {
      satuan: '%',
      min: 0, maks: 100, langkah: 1,
      ambang: [45, 55],
      titik: deret(0, 100, 1).map((x) => ({ x, kategori: kategoriPenguasaan(x) })),
    },
    tepat_sasaran: {
      satuan: 'tembakan',
      min: 0, maks: 15, langkah: 1,
      // kategori menurut selisih (milikmu − lawan), dari −15 sampai +15
      titik: deret(-15, 15, 1).map((x) => ({ x, kategori: kategoriTepat(x, 0) })),
    },
  };
}

export function analisisData() {
  return sekali('data', () => {
    const semua = tabelMatch();
    const { latih, uji } = bagiData();
    const distribusi = (data) => Object.fromEntries(FITUR.map((f) => [f, nf()[f].map((v) => {
      const sub = data.filter((b) => b[f] === v);
      return { nilai: v, n: sub.length, MENANG: menang(sub), TIDAK: sub.length - menang(sub) };
    })]));
    const tanggal = (data) => {
      const t = data.map((b) => b.waktu_mulai.slice(0, 10)).sort();
      return { awal: t[0], akhir: t.at(-1) };
    };
    return {
      kpi: { match: new Set(semua.map((b) => b.kode_match)).size, baris: semua.length, fitur: FITUR.length },
      split: { ...ringkasSplit(), periodeLatih: tanggal(latih), periodeUji: tanggal(uji) },
      diskretisasi: DISKRETISASI,
      label: LABEL,
      hasilAsli: {
        latih: Object.fromEntries(['MENANG', 'SERI', 'KALAH'].map((h) => [h, latih.filter((b) => b.hasil === h).length])),
        uji: Object.fromEntries(['MENANG', 'SERI', 'KALAH'].map((h) => [h, uji.filter((b) => b.hasil === h).length])),
      },
      contoh: [...latih].sort(urutWaktu).slice(0, 10).map(ringkasBaris),
      pratinjau: pratinjauDiskretisasi(),
      distribusi: { latih: distribusi(latih), uji: distribusi(uji) },
    };
  });
}

// ---------------------------------------------------------------- Ringkasan
export function ringkasan() {
  return sekali('ringkasan', () => {
    const data = analisisData();
    const h = analisisId3();
    const urutGain = [...h.gainAkar].sort((a, b) => b.gain - a.gain);
    const pertanyaan = Object.fromEntries(DISKRETISASI.map((d) => [d.fitur, d.pertanyaan]));
    return {
      kpi: {
        match: data.kpi.match,
        baris: data.kpi.baris,
        latih: h.split.latih,
        uji: h.split.uji,
        fitur: FITUR.length,
      },
      jawaban: {
        pertanyaanTerbaik: h.akar,
        teks: 'Tembakan tepat sasaran lebih banyak dari lawan → menang',
        akurasiUji: h.uji.akurasi,
        jumlahAturan: h.jumlahAturan,
        entropyAkar: h.entropyAkar,
        gain: urutGain.map((g) => ({ atribut: g.atribut, pertanyaan: pertanyaan[g.atribut], gain: g.gain })),
        gainRating: h.pohon.gain.keunggulan_rating,
        tidakPayToWin: 'Gain "skuad lebih mahal?" hampir nol: rating skuad hampir tidak membantu menebak pemenang.',
      },
      perjalanan: PERJALANAN,
    };
  });
}

export function semuaHasil() {
  return {
    ringkasan: ringkasan(),
    data: analisisData(),
    id3: analisisId3(),
    kedalaman: analisisKedalaman(),
    galat: analisisGalatId3(),
  };
}
