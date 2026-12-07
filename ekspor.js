#!/usr/bin/env node
// Ekspor semua hasil ID3 ke output/hasil.json (bahan tabel laporan).
// Pakai:  npm run ekspor
//
// Angka ditulis apa adanya (tanpa pembulatan). Pembulatan dilakukan saat menyalin ke laporan.
// Isinya sama dengan yang disajikan API: ringkasan, data, pohon + aturan + metrik, kurva kedalaman,
// galat, contoh mini, 12 kasus beserta langkah perhitungannya.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BATAS_LATIH } from './data/muat.js';
import { semuaHasil } from './analisis.js';
import { analisisMini } from './id3/mini.js';
import { daftarKasus } from './id3/kasus.js';
import { langkahKasus, langkahMini, langkahSimpul } from './id3/langkah.js';
import { angka, persen } from './format.js';

const __filename = fileURLToPath(import.meta.url);
const FILE_KELUARAN = join(dirname(__filename), '..', 'output', 'hasil.json');

// Pohon bersarang → daftar simpul datar (lebih mudah disalin ke tabel laporan).
function simpulDatar(pohon) {
  const hasil = [];
  (function jalan(s, induk, nilaiCabang) {
    hasil.push({
      id: s.id, induk, nilaiCabang, kedalaman: s.kedalaman, jenis: s.jenis, n: s.n,
      distribusi: s.distribusi, entropy: s.entropy, kelas: s.kelas, keyakinan: s.keyakinan,
      atributDipilih: s.jenis === 'cabang' ? s.atribut : null,
      alasanBerhenti: s.alasan ?? null,
      gain: s.rincianGain ?? [],
    });
    for (const c of s.cabang ?? []) jalan(c.simpul, s.id, c.nilai);
  })(pohon, null, null);
  return hasil;
}

export function bangunEkspor() {
  const semua = semuaHasil();
  return {
    meta: {
      judul: 'FIFA ARENA · hasil ID3 (UAS Pemodelan dan Simulasi)',
      dibuat: new Date().toISOString(),
      node: process.version,
      pembagian: `latih: tanggal < ${BATAS_LATIH}; uji: tanggal ≥ ${BATAS_LATIH}`,
      catatan: ['Angka tidak dibulatkan. Teks pada kasus contoh dibulatkan sekali dari nilai mentah.'],
    },
    ...semua,
    simpul: simpulDatar(semua.id3.pohon),
    mini: { ...analisisMini(), langkahHitung: langkahMini() },
    kasus: daftarKasus().map((k) => ({ ...k, langkah: langkahKasus(k.id) })),
    langkahAkar: langkahSimpul(),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  const hasil = bangunEkspor();
  mkdirSync(dirname(FILE_KELUARAN), { recursive: true });
  writeFileSync(FILE_KELUARAN, JSON.stringify(hasil, null, 2) + '\n');
  const h = hasil.id3;
  console.log(`Tersimpan: ${relative(process.cwd(), FILE_KELUARAN)} (${angka(JSON.stringify(hasil).length / 1024, 0)} KB)`);
  console.log(`  Akar = ${h.akar}, ${h.jumlahAturan} aturan, ${hasil.simpul.length} simpul, akurasi uji ${persen(h.uji.akurasi)}`);
  console.log(`  Kasus: ${hasil.kasus.length} (${hasil.kasus.filter((k) => k.hasil.every((x) => x.cocok)).length} cocok dengan PRD)`);
}
