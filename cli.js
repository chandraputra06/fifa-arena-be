#!/usr/bin/env node
// CLI FIFA ARENA (ID3): mencetak perhitungan langkah demi langkah di terminal (PRD_REVISI_ID3 bagian 6).
// Pakai:  npm run cli          → menu interaktif
//         npm run cli -- 2     → langsung jalankan menu nomor 2, lalu keluar
//         npm run keluaran-cli → pilihan 7 (semua) ke laporan/keluaran_cli.txt, tanpa kode warna
// Angka memakai format Indonesia (koma desimal). Warna otomatis mati bila keluaran dialihkan ke berkas
// atau NO_COLOR diset (lihat format.js).

import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { analisisId3, analisisKedalaman, analisisGalatId3, telusurMatch, DISKRETISASI } from './analisis.js';
import { analisisMini } from './id3/mini.js';
import { daftarKasus } from './id3/kasus.js';
import { angka, persen, tabel, judul, subjudul, tulis, catatan, warna } from './format.js';

const n4 = (x) => angka(x, 4);
const p1 = (x) => persen(x, 1);

function teksEntropy(dist) {
  const n = dist.MENANG + dist.TIDAK;
  return ['MENANG', 'TIDAK'].filter((c) => dist[c]).map((c) => `(${dist[c]}/${n})·log₂(${dist[c]}/${n})`).join(' − ');
}

// Rincian satu atribut: n, MENANG, TIDAK, H per nilai, lalu sisa dan gain.
function cetakRincianGain(rg, N) {
  console.log(tabel(['Nilai', 'n', 'MENANG', 'TIDAK', 'H(S_v)', '(n/N)·H'],
    rg.rincian.map((r) => [r.nilai, r.n, r.MENANG, r.TIDAK, r.n ? n4(r.H) : '–', n4(r.bobotH)])));
  tulis(`Sisa = ${rg.rincian.filter((r) => r.n).map((r) => `${r.n}/${N}·${n4(r.H)}`).join(' + ')} = ${n4(rg.sisa)}`);
  tulis(`Gain(${rg.atribut}) = ${n4(rg.hInduk)} − ${n4(rg.sisa)} = ${warna.lime(n4(rg.gain))}`);
}

function cetakUrutanGain(daftar, dipilih) {
  console.log(tabel(['Atribut', 'Sisa', 'Gain'], [...daftar].sort((a, b) => b.gain - a.gain).map((g) => [
    g.atribut === dipilih ? warna.lime(`${g.atribut} ← dipilih`) : g.atribut, n4(g.sisa), n4(g.gain),
  ])));
}

function cetakConfusion(m) {
  console.log(tabel(['', 'Prediksi MENANG', 'Prediksi TIDAK'], [
    ['Aktual MENANG', warna.menang(`TP = ${m.TP}`), warna.kalah(`FN = ${m.FN}`)],
    ['Aktual TIDAK', warna.kalah(`FP = ${m.FP}`), warna.menang(`TN = ${m.TN}`)],
  ]));
  tulis(`Akurasi = (TP + TN) / n = (${m.TP} + ${m.TN}) / ${m.n} = ${warna.lime(persen(m.akurasi))}`);
  tulis(`Presisi = TP / (TP + FP) = ${m.TP} / ${m.TP + m.FP} = ${persen(m.presisi)}`);
  tulis(`Recall  = TP / (TP + FN) = ${m.TP} / ${m.TP + m.FN} = ${persen(m.recall)}`);
  tulis(`F1      = 2·P·R / (P + R) = ${persen(m.f1)}`);
}

// Urutan cabang seperti di web: dari nilai "terbaik" (LEBIH, DOMINAN, UNGGUL) ke yang terburuk.
const urutanNilai = (atribut, nilai) => DISKRETISASI.find((d) => d.fitur === atribut)?.nilai.findIndex((v) => v.nilai === nilai) ?? 0;

// Pohon sebagai teks bercabang (├─ └─).
function cetakPohon(simpul, awalan = '', label = 'akar') {
  const d = simpul.distribusi;
  const info = warna.sage(`n = ${simpul.n}, ${d.MENANG}:${d.TIDAK}, H = ${n4(simpul.entropy)}`);
  if (simpul.jenis === 'daun') {
    const kelas = simpul.kelas === 'MENANG' ? warna.menang(simpul.kelas) : simpul.kelas;
    tulis(`${awalan}${label} → ${warna.tebal(kelas)} ${p1(simpul.keyakinan)}  ${info}`);
    return;
  }
  tulis(`${awalan}${label}: ${warna.tebal(`tanya ${simpul.atribut}?`)}  ${info}`);
  const sambung = awalan.replace('├─ ', '│  ').replace('└─ ', '   ');
  const cabang = [...simpul.cabang].sort((a, b) => urutanNilai(simpul.atribut, a.nilai) - urutanNilai(simpul.atribut, b.nilai));
  cabang.forEach((c, i) => {
    const terakhir = i === cabang.length - 1;
    cetakPohon(c.simpul, sambung + (terakhir ? '└─ ' : '├─ '), `${simpul.atribut} = ${c.nilai}`);
  });
}

// ======================================================================= menu
function menuMini() {
  const m = analisisMini();
  judul('1 · CONTOH MINI · 12 BARIS');
  catatan('Enam pertandingan dari data latih asli, dilihat dari sisi kedua pemain.');
  console.log(tabel(['#', 'Pemain', 'Skor', 'rating', 'bola', 'tepat', 'mode', 'label'],
    m.baris.map((b) => [b.no, b.pemain, b.skor, b.keunggulan_rating, b.penguasaan_bola, b.tepat_sasaran, b.mode, b.label])));
  subjudul('Entropy keranjang awal (tingkat kebingungan)');
  tulis(`Entropy(S) = −${teksEntropy(m.distribusi)} = ${warna.lime(n4(m.entropy))}`);
  for (const g of m.gain) {
    subjudul(`Gain ${g.atribut}`);
    cetakRincianGain(g, m.n);
  }
  subjudul('Urutan gain');
  cetakUrutanGain(m.gain, m.akar);
  tulis(`→ Akar: ${warna.lime(m.akar)}; ${m.semuaCabangMurni ? 'semua cabang murni, pohon selesai.' : 'masih ada cabang tercampur.'}`);
}

function menuGainAkar() {
  const h = analisisId3();
  judul('2 · GAIN AKAR DATA ASLI');
  catatan(`Data latih ${h.split.latih} baris (${h.split.keterangan}).`);
  subjudul('Entropy akar');
  tulis(`Entropy(S) = −${teksEntropy(h.distribusiAkar)} = ${warna.lime(n4(h.entropyAkar))}`);
  for (const g of h.gainAkar) {
    subjudul(`Gain ${g.atribut}`);
    cetakRincianGain(g, h.split.latih);
  }
  subjudul('Urutan gain');
  cetakUrutanGain(h.gainAkar, h.akar);
}

function menuLevel2() {
  const h = analisisId3();
  judul('3 · GAIN LEVEL 2 SETIAP CABANG AKAR');
  for (const c of h.level2) {
    subjudul(`${h.akar} = ${c.nilai}  (n = ${c.n}, MENANG ${c.MENANG}, TIDAK ${c.TIDAK})`);
    tulis(`Entropy = −${teksEntropy({ MENANG: c.MENANG, TIDAK: c.TIDAK })} = ${n4(c.H)}`);
    if (!c.gain.length) {
      tulis(warna.sage('Simpul ini daun, tidak ditanya lagi.'));
      continue;
    }
    cetakUrutanGain(c.gain, c.atribut);
    const dipilih = c.gain.find((g) => g.atribut === c.atribut);
    catatan(`Rincian ${c.atribut}:`);
    cetakRincianGain(dipilih, c.n);
  }
}

function menuPohon() {
  const h = analisisId3();
  judul(`4 · POHON KEDALAMAN ${h.opsi.maksKedalaman} & ${h.jumlahAturan} ATURAN`);
  catatan(`Berhenti jika murni, pertanyaan habis, kedalaman = ${h.opsi.maksKedalaman}, atau baris < ${h.opsi.minSampel}.`);
  cetakPohon(h.pohon);
  subjudul(`${h.jumlahAturan} aturan (keyakinan di data latih, ketepatan di data uji)`);
  console.log(tabel(['#', 'Syarat', 'Kelas', 'Latih', 'Yakin', 'Uji', 'Akurasi uji'], h.evaluasiAturan.map((a, i) => [
    i + 1,
    a.syarat.map((s) => `${s.atribut}=${s.nilai}`).join(' & '),
    a.kelas,
    `${a.kelas === 'MENANG' ? a.latihMenang : a.latihTidak}/${a.latihN}`,
    p1(a.keyakinanLatih),
    `${a.ujiBenar}/${a.ujiN}`,
    p1(a.akurasiUji),
  ])));
  subjudul('Dalam bahasa sehari-hari');
  h.evaluasiAturan.forEach((a, i) => tulis(`${String(i + 1).padStart(2)}. ${a.kalimat}`));
}

function menuEvaluasi() {
  const h = analisisId3();
  const k = analisisKedalaman();
  const g = analisisGalatId3();
  const { pembanding: pb } = h;
  judul('5 · EVALUASI & KURVA KEDALAMAN');
  subjudul(`Confusion matrix pada ${h.split.uji} baris data uji (November)`);
  cetakConfusion(h.uji);
  subjudul('Pembanding akurasi uji');
  console.log(tabel(['Model', 'Aturan', 'Akurasi uji'], [
    [`Tebak selalu ${pb.tebakMayoritas.kelas}`, '–', persen(pb.tebakMayoritas.akurasiUji)],
    [`ID3 tanpa statistik match (${pb.tanpaStatistikMatch.fitur.join(', ')})`, pb.tanpaStatistikMatch.jumlahAturan, persen(pb.tanpaStatistikMatch.uji.akurasi)],
    ['ID3 kedalaman 1', pb.kedalaman1.jumlahAturan, persen(pb.kedalaman1.uji.akurasi)],
    [warna.lime('ID3 kedalaman 2 (dipakai)'), h.jumlahAturan, warna.lime(persen(h.uji.akurasi))],
    ['ID3 pohon penuh', pb.pohonPenuh.jumlahAturan, persen(pb.pohonPenuh.uji.akurasi)],
  ]));
  tulis(`Kedalaman 1 vs 2: ${pb.kedalaman1.daunLevel2BerubahKelas} daun level 2 berubah kelas, ${pb.kedalaman1.prediksiUjiBerbeda} prediksi uji berbeda.`);
  subjudul('Kurva kedalaman');
  console.log(tabel(['Pohon', 'Simpul', 'Daun', 'Akurasi latih', 'Akurasi uji', 'Celah'],
    k.kurva.map((x) => [x.dipakai ? warna.lime(x.nama) : x.nama, x.simpul, x.daun, persen(x.akurasiLatih), persen(x.akurasiUji), `${angka(x.celah * 100, 2)} poin`])));
  tulis(k.tafsiran);
  const pp = pb.pohonPenuh;
  tulis(`Pohon penuh: +${pp.tambahanBenarUji} tebakan benar dari ${h.uji.n} (${angka(pp.selisihUjiPer1000, 2)} per 1.000), `
    + `tetapi ${pp.daunKecil.jumlah} dari ${pp.statistik.daun} daunnya dipelajari dari < ${pp.daunKecil.batasBaris} baris latih.`);
  subjudul('Analisis galat (hasil asli dari tebakan yang salah)');
  console.log(tabel(['Jenis', 'Jumlah', 'MENANG', 'SERI', 'KALAH'], ['FP', 'FN'].map((j) => [
    j, g[j].jumlah, g[j].komposisi.MENANG, g[j].komposisi.SERI, g[j].komposisi.KALAH,
  ])));
  tulis(g.tafsiran);
  tulis(`Baris SERI berlabel TIDAK: ${g.seriLatih} di data latih, ${g.seriUji} di data uji.`);
}

function menuTelusur() {
  judul('6 · TELUSUR KASUS T1–T4');
  for (const k of daftarKasus().filter((x) => x.id.startsWith('T'))) {
    const t = telusurMatch(k.terapkan.kode, k.terapkan.idPemain);
    subjudul(`${k.id} · ${k.judul}`);
    tulis(`${t.kode} (${t.waktu}) · ${t.pemain} vs ${t.lawan} · skor ${t.skor}`);
    const m = t.mentah;
    console.log(tabel(['Fitur', 'Mentah', 'Kategori', 'Ditanya?'], [
      ['keunggulan_rating', `selisih ${angka(m.selisih_rating, 2)}`, t.fitur.keunggulan_rating],
      ['penguasaan_bola', `${m.penguasaan_bola}%`, t.fitur.penguasaan_bola],
      ['tepat_sasaran', `${m.tepat_sasaran} vs ${m.tepat_lawan}`, t.fitur.tepat_sasaran],
      ['mode', '–', t.fitur.mode],
    ].map((b) => [...b, t.fiturDipakai.includes(b[0]) ? `ya, ke-${t.fiturDipakai.indexOf(b[0]) + 1}` : warna.sage('tidak')])));
    t.jalur.forEach((j, i) => {
      const isi = j.jenis === 'cabang'
        ? `tanya ${j.atribut}? jawab ${warna.tebal(j.nilai)}`
        : `daun → ${warna.tebal(j.kelas)} (${p1(t.keyakinan)})`;
      tulis(`  ${i + 1}. ${i === 0 ? 'akar' : `level ${j.kedalaman}`}: ${isi}  ${warna.sage(`n = ${j.n}, ${j.distribusi.MENANG}:${j.distribusi.TIDAK}`)}`);
    });
    const status = t.benar ? warna.menang(`benar (${t.jenis})`) : warna.kalah(`salah (${t.jenis})`);
    tulis(`Prediksi ${warna.tebal(t.prediksi)} · hasil asli ${warna.tebal(t.hasil)} ${t.skor} → ${status}`);
    catatan(k.perhatikan);
  }
}

const MENU = [
  ['Contoh mini (entropy & gain langkah demi langkah)', menuMini],
  ['Gain akar data asli', menuGainAkar],
  ['Gain level 2 setiap cabang', menuLevel2],
  ['Pohon & aturan', menuPohon],
  ['Evaluasi + kurva kedalaman', menuEvaluasi],
  ['Telusur kasus T1–T4', menuTelusur],
  ['Semua', () => MENU.slice(0, 6).forEach(([, f]) => f())],
];

function jalankan(pilihan) {
  const item = MENU[Number(pilihan) - 1];
  if (!item) return false;
  item[1]();
  return true;
}

function cetakMenu() {
  console.log('\n' + warna.lime(warna.tebal('  FIFA ARENA')) + warna.sage('  · UAS Pemodelan dan Simulasi · ID3'));
  MENU.forEach(([nama], i) => console.log(`  ${warna.lime(i + 1)}  ${nama}`));
  console.log(`  ${warna.sage('0')}  Keluar`);
}

async function main() {
  const argumen = process.argv[2];
  if (argumen !== undefined) {
    if (!jalankan(argumen)) {
      console.error(`Pilihan "${argumen}" tidak dikenal. Gunakan 1–${MENU.length}.`);
      process.exitCode = 1;
    }
    return;
  }
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    for (;;) {
      cetakMenu();
      let pilihan;
      try {
        pilihan = (await rl.question(warna.lime(`\n  Pilih [0-${MENU.length}]: `))).trim();
      } catch {
        break; // stdin ditutup (Ctrl+D)
      }
      if (pilihan === '0' || pilihan.toLowerCase() === 'q') break;
      if (!jalankan(pilihan)) console.log(warna.kalah('  Pilihan tidak dikenal.'));
    }
  } finally {
    rl.close();
  }
  console.log(warna.sage('  Sampai jumpa.'));
}

main();
