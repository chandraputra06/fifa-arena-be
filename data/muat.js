// Pemuat data FIFA Arena.
// Membaca CSV di folder data/ (tidak pernah diubah) lalu membangun tiga tabel kerja:
//   1. tabelPemain()  → 50 baris, dipakai Korelasi, Regresi, dan SAW
//   2. tabelMatch()   → 1.088 baris peserta, dipakai Naive Bayes dan ID3
//   3. seriHarian()   → 91 hari, dipakai Exponential Smoothing
// Semua definisi mengikuti PRD bagian 4.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

const __dirname = dirname(fileURLToPath(import.meta.url));
// CSV yang benar-benar dibaca (relatif terhadap folder data). server/dataset/ berisi salinan kelimanya
// supaya repo server (fifa-arena-be) bisa jalan tanpa folder data/ di monorepo.
export const BERKAS_CSV = {
  ringkasan: 'mysql/v_ringkasan_belanja.csv',
  kartu: 'mongodb_flat/kartu_pemain.csv',
  peserta: 'mongodb_flat/match_peserta.csv',
  gol: 'mongodb_flat/gol.csv',
  sesi: 'mongodb_flat/sesi.csv',
};

// Folder data dicari dengan urutan:
//   1. variabel lingkungan DATA_DIR (path relatif dihitung dari folder kerja)
//   2. monorepo:            server/data/muat.js → ../../data
//   3. repo server sendirian: data/muat.js       → ../dataset   (server/dataset, salinan 5 CSV)
// Kandidat 2 dan 3 dipakai bila berisi CSV peserta. Kalau tidak ada yang cocok, kandidat 2 dipakai
// supaya pesan galatnya tetap menunjuk path lama.
export function tentukanDirData({ env = process.env, dirKode = __dirname } = {}) {
  if (env.DATA_DIR) return resolve(env.DATA_DIR);
  const kandidat = [join(dirKode, '..', '..', 'data'), join(dirKode, '..', 'dataset')];
  return kandidat.find((d) => existsSync(join(d, BERKAS_CSV.peserta))) ?? kandidat[0];
}
export const DIR_DATA = tentukanDirData();

// Batas pembagian data latih/uji (berbasis waktu, tanpa angka acak).
export const BATAS_LATIH = '2026-11-01';
// Periode seri harian untuk Exponential Smoothing.
export const TANGGAL_AWAL = '2026-09-01';
export const TANGGAL_AKHIR = '2026-11-30';

// Urutan fitur penting: dipakai sebagai urutan pemecah seri gain di ID3.
export const FITUR = ['keunggulan_rating', 'penguasaan_bola', 'tepat_sasaran', 'mode'];
export const FITUR_SEBELUM_MATCH = ['keunggulan_rating', 'mode'];
export const KELAS = ['MENANG', 'TIDAK'];

function bacaCsv(relatif) {
  const path = join(DIR_DATA, relatif);
  if (!existsSync(path)) {
    throw new Error(`Berkas data tidak ditemukan: ${path}. Set DATA_DIR ke folder yang berisi mysql/ dan mongodb_flat/.`);
  }
  const teks = readFileSync(path, 'utf8');
  return parse(teks, { columns: true, skip_empty_lines: true, trim: true });
}

const angka = (v) => (v === '' || v == null ? null : Number(v));
const rataRata = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;

function kelompokkan(baris, kunci) {
  const peta = new Map();
  for (const b of baris) {
    const k = kunci(b);
    if (!peta.has(k)) peta.set(k, []);
    peta.get(k).push(b);
  }
  return peta;
}

// ---------- data mentah (dibaca sekali, lalu disimpan) ----------
let cache = null;
function dataMentah() {
  if (cache) return cache;
  cache = Object.fromEntries(Object.entries(BERKAS_CSV).map(([nama, relatif]) => [nama, bacaCsv(relatif)]));
  return cache;
}

// Rating skuad = rata-rata rating SEMUA kartu milik pemain.
export function petaRating() {
  const { kartu } = dataMentah();
  const peta = new Map();
  for (const [id, daftar] of kelompokkan(kartu, (k) => Number(k.id_pemain))) {
    peta.set(id, rataRata(daftar.map((k) => Number(k.rating))));
  }
  return peta;
}

// ---------- 1. Tabel pemain (50 baris) ----------
let cachePemain = null;
export function tabelPemain() {
  if (cachePemain) return cachePemain;
  const { ringkasan, peserta, gol, sesi } = dataMentah();
  const rating = petaRating();
  const matchPer = kelompokkan(peserta, (b) => Number(b.id_pemain));
  const golPer = kelompokkan(gol, (b) => Number(b.id_pemain));
  const sesiPer = kelompokkan(sesi, (b) => Number(b.id_pemain));

  cachePemain = ringkasan.map((r) => {
    const id = Number(r.id_pemain);
    const daftarMatch = matchPer.get(id) ?? [];
    const daftarSesi = sesiPer.get(id) ?? [];
    const main = daftarMatch.length;
    const menang = daftarMatch.filter((m) => m.hasil === 'MENANG').length;
    const jumlahGol = (golPer.get(id) ?? []).length;
    return {
      id,
      username: r.username,
      negara: r.negara,
      status: r.status,
      kategori: r.kategori_spender,
      topup: Number(r.total_topup_rp),
      rating: rating.get(id) ?? null,
      main,
      menang,
      win_rate: main > 0 ? (menang / main) * 100 : null,
      gol: jumlahGol,
      gol_per_match: main > 0 ? jumlahGol / main : null,
      tepat_per_match: main > 0 ? rataRata(daftarMatch.map((m) => Number(m.tepat_sasaran))) : null,
      sesi: daftarSesi.length,
      durasi: daftarSesi.length > 0 ? rataRata(daftarSesi.map((s) => Number(s.durasi_menit))) : null,
    };
  });
  return cachePemain;
}

// ---------- 2. Tabel klasifikasi (1.088 baris) ----------
export function kategoriKeunggulan(selisih) {
  if (selisih > 2) return 'UNGGUL';
  if (selisih < -2) return 'KALAH';
  return 'SETARA';
}

export function kategoriPenguasaan(persen) {
  if (persen >= 55) return 'DOMINAN';
  if (persen <= 45) return 'TERTEKAN';
  return 'IMBANG';
}

export function kategoriTepat(milikSendiri, milikLawan) {
  if (milikSendiri > milikLawan) return 'LEBIH';
  if (milikSendiri < milikLawan) return 'KURANG';
  return 'SAMA';
}

let cacheMatch = null;
export function tabelMatch() {
  if (cacheMatch) return cacheMatch;
  const { peserta } = dataMentah();
  const rating = petaRating();

  // tepat_sasaran lawan = total tepat_sasaran di match itu − milik sendiri
  const totalTepat = new Map();
  for (const b of peserta) {
    totalTepat.set(b.kode_match, (totalTepat.get(b.kode_match) ?? 0) + Number(b.tepat_sasaran));
  }

  cacheMatch = peserta.map((b) => {
    const idPemain = Number(b.id_pemain);
    const idLawan = Number(b.id_lawan);
    const ratingPemain = rating.get(idPemain);
    const ratingLawan = rating.get(idLawan);
    const selisih = ratingPemain - ratingLawan;
    const tepat = Number(b.tepat_sasaran);
    const tepatLawan = totalTepat.get(b.kode_match) - tepat;
    const penguasaan = Number(b.penguasaan_bola);
    return {
      kode_match: b.kode_match,
      waktu_mulai: b.waktu_mulai,
      id_pemain: idPemain,
      id_lawan: idLawan,
      hasil: b.hasil,
      // nilai mentah (untuk ditampilkan)
      mentah: {
        rating: ratingPemain,
        rating_lawan: ratingLawan,
        selisih_rating: selisih,
        penguasaan_bola: penguasaan,
        tepat_sasaran: tepat,
        tepat_lawan: tepatLawan,
        skor: angka(b.skor),
        skor_lawan: angka(b.skor_lawan),
      },
      // fitur kategorikal (input Naive Bayes dan ID3)
      keunggulan_rating: kategoriKeunggulan(selisih),
      penguasaan_bola: kategoriPenguasaan(penguasaan),
      tepat_sasaran: kategoriTepat(tepat, tepatLawan),
      mode: b.mode,
      label: b.hasil === 'MENANG' ? 'MENANG' : 'TIDAK',
      bagian: b.waktu_mulai < BATAS_LATIH ? 'latih' : 'uji',
    };
  });
  return cacheMatch;
}

// Daftar nilai tiap fitur, diambil dari SELURUH data (dipakai Laplace & cabang ID3).
export function nilaiFitur(baris = tabelMatch(), fitur = FITUR) {
  const hasil = {};
  for (const f of fitur) hasil[f] = [...new Set(baris.map((b) => b[f]))].sort();
  return hasil;
}

export function bagiData(baris = tabelMatch()) {
  return {
    latih: baris.filter((b) => b.bagian === 'latih'),
    uji: baris.filter((b) => b.bagian === 'uji'),
  };
}

// ---------- 3. Seri harian (91 hari) ----------
function daftarTanggal(awal, akhir) {
  const hasil = [];
  const [y1, m1, d1] = awal.split('-').map(Number);
  const [y2, m2, d2] = akhir.split('-').map(Number);
  const selesai = Date.UTC(y2, m2 - 1, d2);
  for (let t = Date.UTC(y1, m1 - 1, d1); t <= selesai; t += 86_400_000) {
    hasil.push(new Date(t).toISOString().slice(0, 10));
  }
  return hasil;
}

let cacheHarian = null;
export function seriHarian() {
  if (cacheHarian) return cacheHarian;
  const { peserta } = dataMentah();
  // hitung match UNIK per tanggal (1 match = 2 baris peserta)
  const matchPerHari = new Map();
  for (const b of peserta) {
    const tgl = b.waktu_mulai.slice(0, 10);
    if (!matchPerHari.has(tgl)) matchPerHari.set(tgl, new Set());
    matchPerHari.get(tgl).add(b.kode_match);
  }
  cacheHarian = daftarTanggal(TANGGAL_AWAL, TANGGAL_AKHIR).map((tanggal, i) => ({
    t: i + 1,
    tanggal,
    jumlah: matchPerHari.get(tanggal)?.size ?? 0, // hari tanpa match = 0
  }));
  return cacheHarian;
}
