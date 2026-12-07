// Tes endpoint REST API ID3 (server dijalankan di port acak).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buatApp, DAFTAR_ENDPOINT } from '../server.js';
import { barisLatihMini } from '../id3/mini.js';

let server;
let dasar;

before(async () => {
  server = buatApp().listen(0);
  await new Promise((ok) => server.once('listening', ok));
  dasar = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function ambil(path, opsi) {
  const res = await fetch(dasar + path, opsi);
  return { status: res.status, tipe: res.headers.get('content-type'), body: await res.json() };
}
const kirim = (path, body) => ambil(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const dekat = (a, b, label, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);
const MINI = barisLatihMini();

test('GET /api → daftar 12 endpoint ID3', async () => {
  const { status, body } = await ambil('/api');
  assert.equal(status, 200);
  assert.equal(body.endpoint.length, DAFTAR_ENDPOINT.length);
  assert.equal(body.endpoint.length, 12);
});

test('endpoint metode lama sudah tidak ada → 404 JSON', async () => {
  for (const p of ['/api/korelasi', '/api/regresi', '/api/naive-bayes', '/api/saw', '/api/exp-smoothing', '/api/langkah/saw']) {
    const { status, tipe, body } = await ambil(p);
    assert.equal(status, 404, p);
    assert.match(tipe, /application\/json/);
    assert.match(body.error, /tidak ada/);
  }
});

test('GET /api/ringkasan: KPI, jawaban utama, 7 langkah perjalanan', async () => {
  const { status, body } = await ambil('/api/ringkasan');
  assert.equal(status, 200);
  assert.deepEqual(body.kpi, { match: 544, baris: 1088, latih: 752, uji: 336, fitur: 4 });
  assert.equal(body.jawaban.pertanyaanTerbaik, 'tepat_sasaran');
  dekat(body.jawaban.akurasiUji, 0.7887, 'akurasi');
  assert.deepEqual(body.jawaban.gain.map((g) => g.atribut), ['tepat_sasaran', 'penguasaan_bola', 'keunggulan_rating', 'mode']);
  dekat(body.jawaban.gainRating, 0.0104, 'gain rating');
  assert.deepEqual(body.perjalanan.map((p) => p.nomor), ['01', '02', '03', '04', '05', '06', '07']);
});

test('GET /api/data: 10 contoh latih, diskretisasi, distribusi latih/uji', async () => {
  const { status, body } = await ambil('/api/data');
  assert.equal(status, 200);
  assert.equal(body.contoh.length, 10);
  assert.ok(body.contoh.every((b) => b.bagian === 'latih' && b.mentah && b.fitur));
  assert.equal(body.contoh[0].waktu <= body.contoh[9].waktu, true);
  assert.deepEqual(body.diskretisasi.map((d) => d.fitur), ['keunggulan_rating', 'penguasaan_bola', 'tepat_sasaran', 'mode']);
  for (const bagian of ['latih', 'uji']) {
    for (const f of Object.keys(body.distribusi[bagian])) {
      assert.equal(body.distribusi[bagian][f].reduce((s, x) => s + x.n, 0), bagian === 'latih' ? 752 : 336, `${bagian} ${f}`);
    }
  }
  assert.equal(body.hasilAsli.latih.SERI, 120);
  assert.equal(body.split.periodeLatih.awal.slice(0, 7), '2026-09');
  assert.equal(body.split.periodeUji.awal.slice(0, 7), '2026-11');
});

test('GET /api/id3: pohon, gain akar & level 2, aturan + evaluasi, metrik', async () => {
  const { status, body } = await ambil('/api/id3');
  assert.equal(status, 200);
  assert.equal(body.akar, 'tepat_sasaran');
  dekat(body.entropyAkar, 0.9816, 'entropy akar');
  assert.equal(body.gainAkar.length, 4);
  assert.equal(body.level2.length, 3);
  assert.equal(body.jumlahAturan, 9);
  assert.equal(body.evaluasiAturan.length, 9);
  assert.match(body.evaluasiAturan[3].kalimat, /menang 85,5% kali/);
  assert.deepEqual([body.uji.TP, body.uji.FN, body.uji.FP, body.uji.TN], [103, 36, 35, 162]);
  dekat(body.uji.presisi, 0.7464, 'presisi');
  dekat(body.uji.recall, 0.741, 'recall');
  dekat(body.uji.f1, 0.7437, 'F1');
  dekat(body.pembanding.tebakMayoritas.akurasiUji, 0.5863, 'tebakan dasar');
  dekat(body.pembanding.tanpaStatistikMatch.uji.akurasi, 0.5774, 'tanpa statistik match');
});

test('GET /api/id3: pembanding pohon penuh (kotak "kenapa tidak pakai pohon terbesar")', async () => {
  const { body } = await ambil('/api/id3');
  const p = body.pembanding.pohonPenuh;
  assert.equal(p.jumlahAturan, 79);
  dekat(p.uji.akurasi, 0.7946, 'akurasi uji pohon penuh');
  dekat(p.latih.akurasi, 0.8098, 'akurasi latih pohon penuh');
  dekat(p.selisihUjiPer1000, (p.uji.akurasi - body.uji.akurasi) * 1000, 'selisih per 1.000');
  assert.equal(Math.round(p.selisihUjiPer1000), 6);
  assert.equal(p.tambahanBenarUji, 2);
  // hitung ulang daun kecil dari pohon penuh yang dikirim endpoint lain
  const { body: bt } = await ambil('/api/id3/bertahap?maks=penuh&min=0');
  const daun = (s) => (s.jenis === 'daun' ? [s] : s.cabang.flatMap((c) => daun(c.simpul)));
  const semua = daun(bt.pohon);
  assert.equal(semua.length, 79);
  assert.equal(p.daunKecil.jumlah, semua.filter((d) => d.n < p.daunKecil.batasBaris).length);
  assert.equal(p.daunKecil.jumlah, 54);
});

test('GET /api/id3/bertahap: bawaan kedalaman 2, juga 1 dan penuh', async () => {
  const d2 = await ambil('/api/id3/bertahap');
  assert.equal(d2.status, 200);
  assert.deepEqual(d2.body.statistik, { simpul: 13, daun: 9, kedalaman: 2 });
  assert.equal(d2.body.langkah.length, d2.body.jumlahLangkah);
  assert.equal(d2.body.langkah[0].jenis, 'periksa');
  const d1 = await ambil('/api/id3/bertahap?maks=1&min=20');
  assert.deepEqual(d1.body.statistik, { simpul: 4, daun: 3, kedalaman: 1 });
  const penuh = await ambil('/api/id3/bertahap?maks=penuh');
  assert.equal(penuh.body.statistik.daun, 79);
  assert.equal(penuh.body.opsi.maksKedalaman, 'tanpa batas');
  for (const q of ['?maks=5', '?maks=-1', '?maks=1.5', '?maks=abc', '?min=-1', '?min=x']) {
    const r = await ambil(`/api/id3/bertahap${q}`);
    assert.equal(r.status, 400, q);
    assert.ok(r.body.error, q);
  }
});

test('GET /api/id3/kedalaman: 6 skenario', async () => {
  const { status, body } = await ambil('/api/id3/kedalaman');
  assert.equal(status, 200);
  assert.deepEqual(body.kurva.map((k) => k.daun), [1, 3, 9, 27, 57, 79]);
  assert.equal(body.kurva[5].maksKedalaman, null);
  assert.ok(body.tafsiran.includes('overfitting'));
});

test('GET /api/id3/mini: 12 baris + langkah', async () => {
  const { status, body } = await ambil('/api/id3/mini');
  assert.equal(status, 200);
  assert.equal(body.baris.length, 12);
  dekat(body.entropy, 0.9799, 'H');
  assert.equal(body.akar, 'tepat_sasaran');
  assert.deepEqual(body.sorotan.baris, [9, 10]);
  assert.ok(body.langkahPohon.length > 0);
  assert.ok(body.langkahHitung.langkah.length >= 6); // entropy + 4 gain + banding + murni
});

test('POST /api/id3/latih: contoh mini → akar tepat_sasaran', async () => {
  const { status, body } = await kirim('/api/id3/latih', { baris: MINI, maksKedalaman: 2, minSampel: 1 });
  assert.equal(status, 200);
  assert.equal(body.akar, 'tepat_sasaran');
  dekat(body.entropy, 0.9799, 'H');
  assert.ok(body.langkah.length > 0);
  assert.ok(body.langkahHitung.langkah.length > 0);
});

test('POST /api/id3/latih: preset "Semua seri" dari /api/id3/mini → satu daun, entropy 0', async () => {
  const { body: mini } = await ambil('/api/id3/mini');
  const { baris } = mini.preset.semuaSeri;
  assert.equal(baris.length, 12);
  assert.ok(baris.every((b) => b.label === 'TIDAK'));
  assert.deepEqual(mini.preset.contoh.baris, MINI);
  const { status, body } = await kirim('/api/id3/latih', { baris });
  assert.equal(status, 200);
  assert.equal(body.akar, null);
  assert.equal(body.entropy, 0);
  assert.equal(body.pohon.jenis, 'daun');
  assert.equal(body.pohon.kodeAlasan, 'murni');
  assert.deepEqual(body.statistik, { simpul: 1, daun: 1, kedalaman: 0 });
});

test('POST /api/id3/latih: huruf kecil diterima, opsi bawaan dipakai', async () => {
  const baris = MINI.slice(0, 2).map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.toLowerCase()])));
  const { status, body } = await kirim('/api/id3/latih', { baris });
  assert.equal(status, 200);
  assert.deepEqual(body.opsi, { maksKedalaman: 2, minSampel: 1 });
});

test('POST /api/id3/latih: validasi → 400 JSON berbahasa Indonesia', async () => {
  const salah = [
    [{}, /baris harus berupa daftar/],
    [[], /Body harus JSON/],
    [{ baris: MINI.slice(0, 1) }, /2 sampai 40/],
    [{ baris: Array.from({ length: 41 }, () => MINI[0]) }, /2 sampai 40/],
    [{ baris: [MINI[0], { ...MINI[1], mode: 'LIGA' }] }, /Baris 2: Fitur "mode"/],
    [{ baris: [MINI[0], { ...MINI[1], label: 'SERI' }] }, /Baris 2: label/],
    [{ baris: [MINI[0], 'x'] }, /Baris 2 harus berupa objek/],
    [{ baris: MINI, maksKedalaman: 0 }, /maksKedalaman harus bilangan bulat 1 sampai 4/],
    [{ baris: MINI, maksKedalaman: 5 }, /maksKedalaman/],
    [{ baris: MINI, minSampel: 0 }, /minSampel harus bilangan bulat 1 sampai 20/],
    [{ baris: MINI, minSampel: 21 }, /minSampel/],
    [{ baris: MINI, minSampel: 2.5 }, /minSampel/],
    [{ baris: MINI, maksKedalaman: true }, /maksKedalaman/],
  ];
  for (const [body, pola] of salah) {
    const r = await kirim('/api/id3/latih', body);
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
    assert.match(r.body.error, pola);
  }
  const rusak = await kirim('/api/id3/latih', '{"baris": [');
  assert.equal(rusak.status, 400);
  assert.equal(rusak.body.error, 'Body bukan JSON yang valid.');
});

test('POST /api/id3/prediksi: jalur, keyakinan, fitur yang diabaikan', async () => {
  const { status, body } = await kirim('/api/id3/prediksi', {
    keunggulan_rating: 'kalah', penguasaan_bola: 'dominan', tepat_sasaran: 'lebih', mode: 'turnamen',
  });
  assert.equal(status, 200);
  assert.equal(body.kelas, 'MENANG');
  dekat(body.keyakinan, 106 / 124, 'keyakinan', 1e-9);
  assert.deepEqual(body.jalur.map((j) => j.id), ['akar', 'tepat_sasaran=LEBIH', 'tepat_sasaran=LEBIH/penguasaan_bola=DOMINAN']);
  assert.deepEqual(body.fiturDiabaikan, ['keunggulan_rating', 'mode']);
  assert.match(body.aturan, /menang 85,5% kali/);
  const salah = await kirim('/api/id3/prediksi', { keunggulan_rating: 'X' });
  assert.equal(salah.status, 400);
  assert.match(salah.body.error, /keunggulan_rating/);
});

test('GET /api/id3/telusur: pertandingan nyata; 404 bila tidak ada, 400 bila id salah', async () => {
  const { status, body } = await ambil('/api/id3/telusur/M-2026-000379/29');
  assert.equal(status, 200);
  assert.equal(body.pemain, 'mira_nutmeg');
  assert.equal(body.lawan, 'sultan_bima');
  assert.equal(body.skor, '3-3');
  assert.equal(body.jenis, 'FP');
  assert.equal(body.bagian, 'uji');
  assert.equal(body.jalur.at(-1).jenis, 'daun');
  assert.equal((await ambil('/api/id3/telusur/M-2026-999999/29')).status, 404);
  assert.equal((await ambil('/api/id3/telusur/M-2026-000379/abc')).status, 400);
});

test('GET /api/id3/galat: FP 21 SERI + 14 KALAH, FN 36 MENANG, sel confusion matrix', async () => {
  const { status, body } = await ambil('/api/id3/galat');
  assert.equal(status, 200);
  assert.equal(body.FP.jumlah, 35);
  assert.equal(body.FP.komposisi.SERI, 21);
  assert.equal(body.FP.komposisi.KALAH, 14);
  assert.equal(body.FN.komposisi.MENANG, 36);
  assert.equal(body.FP.contoh.length, 5);
  assert.deepEqual(Object.fromEntries(Object.entries(body.sel).map(([k, v]) => [k, v.length])), { TP: 103, TN: 162, FP: 35, FN: 36 });
});

test('GET /api/langkah/id3: simpul, data mini, kasus, dan galat input', async () => {
  const daun = await ambil('/api/langkah/id3?simpul=tepat_sasaran:KURANG,penguasaan_bola:TERTEKAN');
  assert.equal(daun.status, 200);
  assert.match(daun.body.langkah.at(-1).substitusi[0], /JIKA tepat_sasaran = KURANG DAN penguasaan_bola = TERTEKAN MAKA TIDAK/);
  const k1 = await ambil('/api/langkah/id3?pohon=kedalaman1&simpul=tepat_sasaran:SAMA');
  assert.equal(k1.status, 200);
  assert.match(k1.body.ringkas, /kedalaman1/);
  const m = await ambil('/api/langkah/id3?data=mini');
  assert.equal(m.status, 200);
  assert.match(m.body.langkah[0].hasil, /0,9799/);
  const kasus = await ambil('/api/langkah/id3?kasus=t3');
  assert.equal(kasus.status, 200);
  assert.equal(kasus.body.kasus, 'T3');
  for (const q of ['?simpul=tepat_sasaran:LEBIH,mode:RANKED', '?simpul=xx:Y', '?pohon=aneh', '?data=lain', '?kasus=Z9']) {
    assert.equal((await ambil(`/api/langkah/id3${q}`)).status, 400, q);
  }
});

test('endpoint tidak dikenal → 404 JSON', async () => {
  const { status, body } = await ambil('/api/tidak-ada');
  assert.equal(status, 404);
  assert.match(body.error, /tidak ada/);
});

test('GET /api/data: tabel pratinjau slider memakai batas diskretisasi PRD', async () => {
  const { body } = await ambil('/api/data');
  const kat = (fitur, x) => body.pratinjau[fitur].titik.find((t) => t.x === x).kategori;
  assert.deepEqual([-15, -2.5, -2, 0, 2, 2.5, 15].map((x) => kat('keunggulan_rating', x)), ['KALAH', 'KALAH', 'SETARA', 'SETARA', 'SETARA', 'UNGGUL', 'UNGGUL']);
  assert.deepEqual([0, 45, 46, 54, 55, 100].map((x) => kat('penguasaan_bola', x)), ['TERTEKAN', 'TERTEKAN', 'IMBANG', 'IMBANG', 'DOMINAN', 'DOMINAN']);
  assert.deepEqual([-3, -1, 0, 1, 3].map((x) => kat('tepat_sasaran', x)), ['KURANG', 'KURANG', 'SAMA', 'LEBIH', 'LEBIH']);
  assert.equal(body.pratinjau.keunggulan_rating.titik.length, 61);
  assert.equal(body.pratinjau.penguasaan_bola.titik.length, 101);
});

test('GET /api/id3/mini: kurva H(p) 0 → 1 → 0', async () => {
  const { body } = await ambil('/api/id3/mini');
  const k = body.kurvaEntropy;
  assert.equal(k.length, 101);
  assert.equal(k[0].H, 0);
  assert.equal(k[50].H, 1);
  assert.equal(k[100].H, 0);
  dekat(k[25].H, 0.8113, 'H(0,25)'); // sama dengan H cabang LEBIH (240/80) di data asli
});

test('GET /api/sehat → { ok: true } untuk healthcheck Railway', async () => {
  const r = await ambil('/api/sehat');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test('buatApp({ sajikanWeb: false }): hanya API, tanpa web/dist', async () => {
  const s = buatApp({ sajikanWeb: false }).listen(0);
  await new Promise((ok) => s.once('listening', ok));
  try {
    const url = `http://127.0.0.1:${s.address().port}`;
    const sehat = await fetch(`${url}/api/sehat`);
    assert.equal(sehat.status, 200);
    const akar = await fetch(`${url}/`, { headers: { accept: 'text/html' } });
    assert.equal(akar.status, 404);
    assert.ok(!(await akar.text()).includes('id="root"'), 'tidak boleh menyajikan index.html');
  } finally {
    s.close();
  }
});
