// Mencocokkan angka ID3 Node.js dengan acuan Python (toleransi 1e-3):
//   - verifikasi/acuan.json     → bagian ID3 dan pembagian data (acuan lama, tetap berlaku)
//   - verifikasi/id3_dalam.json → gain level 2, evaluasi per aturan, kurva kedalaman, telusur, galat
//   - verifikasi/id3_mini.json  → contoh mini 12 baris
// Jalankan: npm test (dari root proyek). Di repo server sendirian (tanpa verifikasi/), blok acuan dilewati.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { tabelMatch, bagiData, nilaiFitur, FITUR } from '../data/muat.js';
import {
  analisisId3, analisisKedalaman, analisisGalatId3, telusurMatch, pohonUtama, semuaHasil,
} from '../analisis.js';
import {
  entropy, rinciGain, mayoritas, bangunPohon, bangunPohonBertahap, telusuri, prediksi,
  kurvaKedalaman, evaluasiAturan, analisisGalat, statistikPohon,
} from '../metode/id3.js';
import { analisisMini, BARIS_MINI, barisLatihMini } from '../id3/mini.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR_ACUAN = join(__dirname, '..', '..', 'verifikasi');
const ADA_ACUAN = existsSync(DIR_ACUAN);
const LEWATI = ADA_ACUAN ? false : 'verifikasi/ hanya ada di monorepo; jalankan npm test dari root monorepo';
const baca = (nama) => (ADA_ACUAN ? JSON.parse(readFileSync(join(DIR_ACUAN, nama), 'utf8')) : null);
// Blok yang memakai file acuan: dilewati bila verifikasi/ tidak ada.
const describeAcuan = (nama, fn) => describe(nama, { skip: LEWATI }, fn);
const acuan = baca('acuan.json');
const dalam = baca('id3_dalam.json');
const mini = baca('id3_mini.json');
const TOL = 1e-3;

function dekat(aktual, harapan, label, tol = TOL) {
  assert.ok(
    Math.abs(aktual - harapan) <= tol,
    `${label}: dapat ${aktual}, acuan ${harapan} (selisih ${Math.abs(aktual - harapan)})`,
  );
}

function cocokMetrik(m, ac, label) {
  for (const k of ['TP', 'TN', 'FP', 'FN']) assert.equal(m[k], ac[k], `${label} ${k}`);
  for (const k of ['akurasi', 'presisi', 'recall', 'f1']) dekat(m[k], ac[k], `${label} ${k}`);
}

// Bandingkan satu rinciGain dengan bentuk Python { atribut, H_induk, sisa, gain, rincian[] }.
function cocokRinciGain(rg, ac, label) {
  assert.equal(rg.atribut, ac.atribut, `${label} atribut`);
  dekat(rg.hInduk, ac.H_induk, `${label} H induk`);
  dekat(rg.sisa, ac.sisa, `${label} sisa`);
  dekat(rg.gain, ac.gain, `${label} gain`);
  assert.equal(rg.rincian.length, ac.rincian.length, `${label} jumlah nilai`);
  ac.rincian.forEach((r, i) => {
    const x = rg.rincian[i];
    assert.equal(x.nilai, r.nilai, `${label} nilai ke-${i}`);
    for (const k of ['n', 'MENANG', 'TIDAK']) assert.equal(x[k], r[k], `${label} ${r.nilai} ${k}`);
    dekat(x.H, r.H, `${label} ${r.nilai} H`);
    dekat(x.bobotH, r.bobotH, `${label} ${r.nilai} bobotH`);
  });
}

// ---------------------------------------------------------------- R1: acuan lama
describeAcuan('Data · muat & pembagian (acuan.json)', () => {
  test('1.088 baris peserta dari 544 match', () => {
    assert.equal(tabelMatch().length, 1088);
    assert.equal(new Set(tabelMatch().map((b) => b.kode_match)).size, 544);
  });

  test('pembagian latih/uji berbasis waktu', () => {
    const { latih, uji } = bagiData();
    const menang = (a) => a.filter((b) => b.label === 'MENANG').length;
    assert.equal(latih.length, acuan.split.latih);
    assert.equal(uji.length, acuan.split.uji);
    assert.equal(menang(latih), acuan.split.latih_menang);
    assert.equal(menang(uji), acuan.split.uji_menang);
  });
});

describeAcuan('ID3 · acuan lama (acuan.json)', () => {
  const hasil = analisisId3();

  test('entropy akar', () => dekat(hasil.entropyAkar, acuan.id3_entropy_akar, 'entropy akar'));

  test('gain 4 atribut di akar', () => {
    for (const [atribut, g] of Object.entries(acuan.id3_gain_akar)) dekat(hasil.pohon.gain[atribut], g, `gain ${atribut}`);
    assert.equal(hasil.akar, 'tepat_sasaran');
  });

  test('cabang level 1', () => {
    for (const [nilai, ket] of Object.entries(acuan.id3_aturan_level1)) {
      const anak = hasil.pohon.cabang.find((c) => c.nilai === nilai).simpul;
      const ringkas = anak.jenis === 'daun' ? `daun:${anak.kelas}` : `split:${anak.atribut}`;
      assert.equal(ringkas, ket, `cabang ${nilai}`);
    }
  });

  test('9 aturan, teks persis sama', () => {
    assert.equal(hasil.jumlahAturan, acuan.id3_jumlah_aturan);
    assert.deepEqual(hasil.aturan.map((a) => a.teks), acuan.id3_aturan);
  });

  test('confusion matrix & metrik data uji', () => cocokMetrik(hasil.uji, acuan.id3_uji, 'ID3'));

  test('tanpa statistik match (hanya rating + mode)', () => {
    dekat(hasil.pembanding.tanpaStatistikMatch.uji.akurasi, acuan.id3_tanpa_statistik_match_akurasi, 'akurasi');
  });

  test('tebakan dasar (selalu TIDAK) = 58,63%', () => {
    assert.equal(hasil.pembanding.tebakMayoritas.kelas, 'TIDAK');
    dekat(hasil.pembanding.tebakMayoritas.akurasiUji, 0.5863, 'tebak mayoritas');
  });

  test('pohon penuh tanpa batas = 79 aturan', () => {
    assert.equal(hasil.pembanding.pohonPenuh.jumlahAturan, 79);
  });
});

// ---------------------------------------------------------------- R2: id3_dalam.json
describeAcuan('ID3 · gain level 2 (id3_dalam.json → level2)', () => {
  const hasil = analisisId3();
  for (const [nilai, ac] of Object.entries(dalam.level2)) {
    test(`cabang tepat_sasaran = ${nilai}`, () => {
      const c = hasil.level2.find((x) => x.nilai === nilai);
      assert.equal(c.n, ac.n);
      assert.equal(c.MENANG, ac.MENANG);
      assert.equal(c.TIDAK, ac.TIDAK);
      dekat(c.H, ac.H, `H ${nilai}`);
      assert.equal(c.gain.length, ac.gain.length);
      ac.gain.forEach((g, i) => cocokRinciGain(c.gain[i], g, `${nilai} → ${g.atribut}`));
      const terbaik = ac.gain.reduce((a, b) => (b.gain > a.gain ? b : a));
      assert.equal(c.atribut, terbaik.atribut, `atribut level 2 di ${nilai}`);
    });
  }
});

describeAcuan('ID3 · evaluasi per aturan (id3_dalam.json → aturan)', () => {
  const ev = analisisId3().evaluasiAturan;
  test('9 aturan dengan urutan, kelas, latih, dan uji yang sama', () => {
    assert.equal(ev.length, dalam.aturan.length);
    dalam.aturan.forEach((ac, i) => {
      const a = ev[i];
      assert.equal(a.teks, ac.jika, `aturan ${i + 1}`);
      assert.equal(a.kelas, ac.maka);
      assert.equal(a.latihN, ac.latih_n);
      assert.equal(a.latihMenang, ac.latih_menang);
      assert.equal(a.ujiN, ac.uji_n);
      assert.equal(a.ujiBenar, ac.uji_benar);
      dekat(a.keyakinanLatih * 100, ac.latih_conf, `keyakinan ${ac.jika}`, 0.05 + 1e-9);
      dekat(a.akurasiUji * 100, ac.uji_akurasi, `akurasi uji ${ac.jika}`, 0.05 + 1e-9);
    });
  });

  test('total benar per aturan = TP + TN', () => {
    const { TP, TN, n } = analisisId3().uji;
    assert.equal(ev.reduce((s, a) => s + a.ujiBenar, 0), TP + TN);
    assert.equal(ev.reduce((s, a) => s + a.ujiN, 0), n);
  });
});

describeAcuan('ID3 · kurva kedalaman (id3_dalam.json → kurva_kedalaman)', () => {
  const kurva = analisisKedalaman().kurva;
  test('6 skenario: simpul, daun, akurasi latih & uji', () => {
    assert.equal(kurva.length, dalam.kurva_kedalaman.length);
    dalam.kurva_kedalaman.forEach((ac, i) => {
      const k = kurva[i];
      assert.equal(k.maksKedalaman, ac.maks, `${ac.nama} maks`);
      assert.equal(k.minSampel, ac.min_sampel, `${ac.nama} min`);
      assert.equal(k.simpul, ac.simpul, `${ac.nama} simpul`);
      assert.equal(k.daun, ac.daun, `${ac.nama} daun`);
      dekat(k.akurasiLatih, ac.akurasi_latih / 100, `${ac.nama} akurasi latih`);
      dekat(k.akurasiUji, ac.akurasi_uji / 100, `${ac.nama} akurasi uji`);
    });
  });

  test('kedalaman 1 dan 2: akurasi sama, level 2 tidak mengubah kelas', () => {
    assert.equal(kurva[1].benarUji, kurva[2].benarUji);
    assert.equal(kurva[1].benarLatih, kurva[2].benarLatih);
    const k1 = analisisId3().pembanding.kedalaman1;
    assert.equal(k1.prediksiUjiBerbeda, 0);
    assert.equal(k1.daunLevel2BerubahKelas, 0);
  });

  test('kedalaman pohon: 0, 1, 2, 3, 4, dan 4 (pohon penuh memakai keempat atribut)', () => {
    assert.deepEqual(kurva.map((k) => k.kedalaman), dalam.kurva_kedalaman.map((k) => k.kedalaman));
    assert.deepEqual(kurva.map((k) => k.kedalaman), [0, 1, 2, 3, 4, 4]);
  });
});

describeAcuan('ID3 · telusur & galat (id3_dalam.json → telusur, uji_hasil_asli_pada_FP/FN)', () => {
  for (const [kelompok, daftar] of Object.entries(dalam.telusur)) {
    for (const ac of daftar) {
      test(`${kelompok}: ${ac.kode} pemain #${ac.id}`, () => {
        const t = telusurMatch(ac.kode, ac.id);
        assert.equal(t.idLawan, ac.lawan);
        assert.equal(t.waktu, ac.waktu);
        assert.equal(t.skor, ac.skor);
        assert.equal(t.hasil, ac.hasil);
        assert.equal(t.label, ac.label);
        assert.equal(t.prediksi, ac.pred);
        assert.equal(t.mentah.penguasaan_bola, ac.bola);
        assert.equal(t.mentah.tepat_sasaran, ac.tepat);
        assert.equal(t.mentah.tepat_lawan, ac.tepat_lawan);
        dekat(t.mentah.selisih_rating, ac.selisih_rating, 'selisih rating', 0.005 + 1e-9);
        for (const f of FITUR) assert.equal(t.fitur[f], ac[f], f);
      });
    }
  }

  test('contoh telusur adalah yang paling awal di data uji untuk kelompoknya', () => {
    const g = analisisGalatId3();
    assert.equal(g.sel.FP[0].kode, dalam.telusur.salah_fp[0].kode);
    assert.equal(g.sel.FP[0].idPemain, dalam.telusur.salah_fp[0].id);
    assert.equal(g.sel.FN[0].kode, dalam.telusur.salah_fn[0].kode);
    assert.equal(g.sel.FN[0].idPemain, dalam.telusur.salah_fn[0].id);
  });

  test('FP 35 = 21 SERI + 14 KALAH; FN 36 = semuanya MENANG', () => {
    const g = analisisGalatId3();
    for (const [k, v] of Object.entries(dalam.uji_hasil_asli_pada_FP)) assert.equal(g.FP.komposisi[k], v, `FP ${k}`);
    for (const [k, v] of Object.entries(dalam.uji_hasil_asli_pada_FN)) assert.equal(g.FN.komposisi[k], v, `FN ${k}`);
    const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    assert.equal(g.FP.jumlah, total(dalam.uji_hasil_asli_pada_FP));
    assert.equal(g.FN.jumlah, total(dalam.uji_hasil_asli_pada_FN));
    assert.equal(g.sel.FP.length, g.FP.jumlah);
    assert.equal(g.sel.TP.length + g.sel.TN.length + g.sel.FP.length + g.sel.FN.length, 336);
  });

  test('120 baris SERI di data latih (dilabeli TIDAK)', () => {
    assert.equal(analisisGalatId3().seriLatih, dalam.seri_total_latih);
    assert.ok(bagiData().latih.filter((b) => b.hasil === 'SERI').every((b) => b.label === 'TIDAK'));
  });
});

// ---------------------------------------------------------------- R2: id3_mini.json
describeAcuan('Contoh mini (id3_mini.json)', () => {
  const m = analisisMini();

  test('12 baris sama dengan acuan dan sama dengan data asli', () => {
    assert.equal(BARIS_MINI.length, mini.baris.length);
    const peta = new Map(tabelMatch().map((b) => [`${b.kode_match}|${b.id_pemain}`, b]));
    mini.baris.forEach((ac, i) => {
      const b = BARIS_MINI[i];
      assert.equal(b.kode, ac.kode);
      assert.equal(String(b.idPemain), ac.id);
      assert.equal(b.skor, ac.skor);
      for (const f of [...FITUR, 'label']) assert.equal(b[f], ac[f], `baris ${i + 1} ${f}`);
      const asli = peta.get(`${b.kode}|${b.idPemain}`);
      assert.equal(asli.bagian, 'latih', `baris ${i + 1} dari data latih`);
      for (const f of [...FITUR, 'label']) assert.equal(asli[f], b[f], `baris ${i + 1} ${f} = data asli`);
      assert.equal(`${asli.mentah.skor}-${asli.mentah.skor_lawan}`, b.skor);
    });
  });

  test('entropy 5 MENANG : 7 TIDAK = 0,9799', () => {
    assert.deepEqual(m.distribusi, { MENANG: 5, TIDAK: 7 });
    dekat(m.entropy, mini.H, 'H');
  });

  for (const f of FITUR) {
    test(`gain ${f} beserta rincian tiap nilai (termasuk n = 0)`, () => {
      const g = m.gain.find((x) => x.atribut === f);
      const ac = mini.gain[f];
      dekat(g.gain, ac.gain, `gain ${f}`);
      dekat(g.sisa, ac.sisa, `sisa ${f}`);
      assert.equal(g.rincian.length, ac.rincian.length);
      ac.rincian.forEach(([nilai, n, menang, tidak, H, bobotH], i) => {
        const r = g.rincian[i];
        assert.equal(r.nilai, nilai);
        assert.equal(r.n, n);
        assert.equal(r.MENANG, menang);
        assert.equal(r.TIDAK, tidak);
        dekat(r.H, Math.abs(H), `${f} ${nilai} H`);
        dekat(r.bobotH, Math.abs(bobotH), `${f} ${nilai} bobotH`);
      });
    });
  }

  test('pohon: satu pertanyaan (tepat_sasaran) → 3 daun murni', () => {
    assert.equal(m.akar, 'tepat_sasaran');
    assert.deepEqual(m.urutanGain, ['tepat_sasaran', 'keunggulan_rating', 'penguasaan_bola', 'mode']);
    assert.equal(m.semuaCabangMurni, true);
    assert.deepEqual(statistikPohon(m.pohon), { simpul: 4, daun: 3, kedalaman: 1 });
    for (const c of m.pohon.cabang) assert.equal(c.simpul.kodeAlasan, 'murni');
  });
});

// ---------------------------------------------------------------- R2: fungsi baru id3.js
describe('id3.js · fungsi baru', () => {
  const nf = nilaiFitur(tabelMatch(), FITUR);
  const { latih, uji } = bagiData();

  test('hitung tangan: entropy, gain, mayoritas', () => {
    const L = (arr) => arr.map((label) => ({ label }));
    dekat(entropy(L(['MENANG', 'TIDAK'])), 1, 'entropy 1:1', 1e-12);
    dekat(entropy(L(['MENANG', 'MENANG'])), 0, 'entropy murni', 1e-12);
    dekat(entropy([]), 0, 'entropy kosong', 1e-12);
    const data = [
      { a: 'x', label: 'MENANG' }, { a: 'x', label: 'MENANG' },
      { a: 'y', label: 'TIDAK' }, { a: 'y', label: 'TIDAK' },
    ];
    dekat(rinciGain(data, 'a').gain, 1, 'gain pemisah sempurna', 1e-12);
    assert.equal(mayoritas({ MENANG: 3, TIDAK: 3 }), 'MENANG', 'seri → MENANG');
  });

  test('rinciGain: nilai yang tidak muncul tetap ada dengan n = 0', () => {
    const data = [{ a: 'x', label: 'MENANG' }, { a: 'y', label: 'TIDAK' }];
    const g = rinciGain(data, 'a', ['x', 'y', 'z']);
    assert.deepEqual(g.rincian.map((r) => [r.nilai, r.n, r.H, r.bobotH]), [['x', 1, 0, 0], ['y', 1, 0, 0], ['z', 0, 0, 0]]);
    dekat(g.gain, 1, 'gain', 1e-12);
  });

  test('bangunPohonBertahap menghasilkan pohon yang sama dengan bangunPohon', () => {
    for (const opsi of [{ maksKedalaman: 2, minSampel: 20 }, { maksKedalaman: Infinity, minSampel: 0 }]) {
      const biasa = bangunPohon(latih, FITUR, { ...opsi, nilaiFitur: nf });
      const { pohon } = bangunPohonBertahap(latih, { atribut: FITUR, ...opsi, nilaiFitur: nf });
      assert.deepEqual(pohon, biasa);
    }
  });

  test('langkah bertahap: urutan periksa → gain → pilih → cabang, setiap simpul diperiksa sekali', () => {
    const { pohon, langkah } = bangunPohonBertahap(latih, { atribut: FITUR, maksKedalaman: 2, minSampel: 20, nilaiFitur: nf });
    assert.deepEqual(langkah.slice(0, 4).map((l) => l.jenis), ['periksa', 'gain', 'pilih', 'cabang']);
    assert.equal(langkah[2].atribut, 'tepat_sasaran');
    assert.deepEqual(langkah.map((l) => l.nomor), langkah.map((_, i) => i + 1));
    const st = statistikPohon(pohon);
    assert.equal(langkah.filter((l) => l.jenis === 'periksa').length, st.simpul);
    assert.equal(langkah.filter((l) => l.jenis === 'daun').length, st.daun);
    assert.equal(langkah.filter((l) => l.jenis === 'pilih').length, st.simpul - st.daun);
    const daun = langkah.filter((l) => l.jenis === 'daun');
    assert.ok(daun.every((l) => l.kodeAlasan === 'kedalaman_maks'), 'kedalaman 2: semua daun karena kedalaman maksimum');
    // setiap cabang yang diumumkan benar-benar diperiksa sesudahnya
    for (const c of langkah.filter((l) => l.jenis === 'cabang')) {
      for (const anak of c.cabang) {
        assert.ok(langkah.findIndex((l) => l.jenis === 'periksa' && l.simpul === anak.simpul) > c.nomor - 1, anak.simpul);
      }
    }
  });

  test('alasan berhenti: murni, sampel kurang, atribut habis, cabang kosong', () => {
    const kode = (opsi, data = latih) => new Set(
      bangunPohonBertahap(data, { atribut: FITUR, nilaiFitur: nf, ...opsi }).langkah.filter((l) => l.jenis === 'daun').map((l) => l.kodeAlasan),
    );
    assert.ok(kode({ maksKedalaman: Infinity, minSampel: 0 }).has('atribut_habis'));
    assert.ok(kode({ maksKedalaman: Infinity, minSampel: 0 }).has('murni'));
    assert.ok(kode({ maksKedalaman: 4, minSampel: 20 }).has('sampel_kurang'));
    assert.ok(kode({ maksKedalaman: 2, minSampel: 1 }, barisLatihMini()).has('murni'));
    assert.ok(kode({ maksKedalaman: 2, minSampel: 1 }, barisLatihMini().slice(0, 4)).has('kosong'), 'mini 4 baris: cabang SAMA kosong');
  });

  test('telusuri: jalur akar → daun dan prediksi sama dengan prediksi()', () => {
    const pohon = pohonUtama();
    for (const b of uji) {
      const t = telusuri(pohon, b);
      assert.equal(t.kelas, prediksi(pohon, b));
      assert.equal(t.jalur[0].id, 'akar');
      assert.equal(t.jalur.at(-1).jenis, 'daun');
    }
    const t = telusuri(pohon, { tepat_sasaran: 'KURANG', penguasaan_bola: 'TERTEKAN', keunggulan_rating: 'UNGGUL', mode: 'RANKED' });
    assert.deepEqual(t.fiturDipakai, ['tepat_sasaran', 'penguasaan_bola']);
    assert.equal(t.daun.id, 'tepat_sasaran=KURANG/penguasaan_bola=TERTEKAN');
    assert.equal(t.kelas, 'TIDAK');
    dekat(t.daun.keyakinan, 121 / 124, 'keyakinan', 1e-12);
  });

  test('kurvaKedalaman, evaluasiAturan, analisisGalat bisa dipakai langsung', () => {
    const k = kurvaKedalaman(latih, uji, { atribut: FITUR, nilaiFitur: nf });
    assert.equal(k.length, 6);
    assert.equal(k.filter((x) => x.dipakai).length, 1);
    const pohon = pohonUtama();
    assert.equal(evaluasiAturan(pohon, uji).length, 9);
    const g = analisisGalat(pohon, uji);
    assert.equal(g.FP.jumlah, 35);
    assert.equal(g.FN.jumlah, 36);
  });
});

test('semua hasil bisa di-serialisasi ke JSON (untuk API & ekspor)', () => {
  const teks = JSON.stringify(semuaHasil());
  assert.ok(teks.length > 1000);
  assert.ok(!teks.includes('NaN'));
});
