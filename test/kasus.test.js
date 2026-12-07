// Tes 12 kasus contoh ID3 (PRD_REVISI_ID3 bagian 5): angka backend harus sama dengan "Hasil yang
// diharapkan", baik dihitung langsung maupun lewat API seperti saat tombol Terapkan di web ditekan.

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { KASUS, daftarKasus, cariKasus, cocok, barisPayToWin } from '../id3/kasus.js';
import { langkahKasus } from '../id3/langkah.js';
import { barisLatihMini } from '../id3/mini.js';
import { buatApp } from '../server.js';

const ID_KASUS = ['M1', 'M2', 'P1', 'D1', 'D2', 'D3', 'R1', 'R2', 'T1', 'T2', 'T3', 'T4'];

describe('Kasus ID3 · angka sesuai PRD', () => {
  for (const k of daftarKasus()) {
    test(`${k.id} (${k.halaman}) · ${k.judul}`, () => {
      for (const h of k.hasil) assert.ok(h.cocok, `${k.id} ${h.label}: dapat ${h.teks}, harapan ${h.harapan}`);
    });
  }
});

describe('Kasus ID3 · kelengkapan', () => {
  test('tepat 12 kasus, id dan urutan sesuai PRD', () => {
    assert.deepEqual(daftarKasus().map((k) => k.id), ID_KASUS);
  });

  test('halaman: M → 03, P → 04, D → 05, R/T → 06', () => {
    const halaman = { M: '03', P: '04', D: '05', R: '06', T: '06' };
    for (const k of daftarKasus()) assert.equal(k.halaman, halaman[k.id[0]], k.id);
  });

  test('setiap kasus punya cerita, input, petunjuk, dan minimal satu angka', () => {
    for (const k of daftarKasus()) {
      assert.ok(k.cerita && k.perhatikan && k.judul, k.id);
      assert.ok(k.terapkan && typeof k.terapkan === 'object', k.id);
      assert.ok(k.hasil.length > 0, k.id);
    }
  });

  test('P1 hanya mengubah rating semua baris dan tepat_sasaran baris 3', () => {
    const asli = barisLatihMini();
    const ubah = barisPayToWin();
    assert.equal(ubah.length, 12);
    ubah.forEach((b, i) => {
      assert.equal(b.keunggulan_rating, b.label === 'MENANG' ? 'UNGGUL' : 'KALAH');
      assert.equal(b.tepat_sasaran, i === 2 ? 'SAMA' : asli[i].tepat_sasaran);
      assert.equal(b.penguasaan_bola, asli[i].penguasaan_bola);
      assert.equal(b.mode, asli[i].mode);
      assert.equal(b.label, asli[i].label);
    });
    assert.equal(cariKasus('P1').pesan.includes('0,0104'), true);
  });

  test('pemeriksa cocok() menolak angka yang meleset', () => {
    assert.equal(cocok(0.9799, { nilai: 0.9799, desimal: 4 }), true);
    assert.equal(cocok(0.98, { nilai: 0.9799, desimal: 4 }), false);
    assert.equal(cocok(97.64, { nilai: 97.6, desimal: 1 }), true);
    assert.equal(cocok(97.66, { nilai: 97.6, desimal: 1 }), false);
    assert.equal(cocok('TIDAK', { nilai: 'MENANG' }), false);
  });

  test('data kasus tidak ikut mengirim fungsi', () => {
    const teks = JSON.stringify(daftarKasus());
    assert.ok(!teks.includes('ambil'));
    assert.equal(KASUS.every((k) => k.harapan.every((h) => typeof h.ambil === 'function')), true);
  });

  test('setiap kasus punya langkah perhitungan', () => {
    for (const id of ID_KASUS) {
      const l = langkahKasus(id);
      assert.equal(l.kasus, id);
      assert.ok(l.langkah.length > 0, id);
      for (const s of l.langkah) assert.ok(s.judul, `${id}: setiap langkah berjudul`);
    }
  });
});

describe('Kasus ID3 · lewat API seperti web', () => {
  let server;
  let dasar;
  before(async () => {
    server = buatApp().listen(0);
    await new Promise((ok) => server.once('listening', ok));
    dasar = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());
  const ambil = async (path, opsi) => {
    const res = await fetch(dasar + path, opsi);
    return { status: res.status, body: await res.json() };
  };
  const kirim = (path, body) => ambil(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const dekat = (a, b, label, tol = 5e-5) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}`);

  test('GET /api/kasus → 12 kasus, semua cocok', async () => {
    const { status, body } = await ambil('/api/kasus');
    assert.equal(status, 200);
    assert.equal(body.jumlah, 12);
    assert.deepEqual(body.kasus.map((k) => k.id), ID_KASUS);
    assert.ok(body.kasus.every((k) => k.hasil.every((h) => h.cocok)));
  });

  test('M1/M2 lewat GET /api/id3/mini', async () => {
    const { body } = await ambil('/api/id3/mini');
    const g = (a) => body.gain.find((x) => x.atribut === a).gain;
    dekat(g('tepat_sasaran'), 0.9799, 'M1 gain');
    dekat(g('mode'), 0.0041, 'M2 gain');
  });

  test('P1 lewat POST /api/id3/latih dengan input Terapkan', async () => {
    const t = cariKasus('P1').terapkan;
    const { status, body } = await kirim('/api/id3/latih', { baris: t.baris, maksKedalaman: t.maksKedalaman, minSampel: t.minSampel });
    assert.equal(status, 200);
    assert.equal(body.akar, 'keunggulan_rating');
    const g = (a) => body.gainAkar.find((x) => x.atribut === a).gain;
    dekat(g('keunggulan_rating'), 0.9799, 'rating');
    dekat(g('tepat_sasaran'), 0.7503, 'tepat');
    dekat(g('penguasaan_bola'), 0.1465, 'bola');
    dekat(g('mode'), 0.0041, 'mode');
  });

  test('D1/D2 lewat GET /api/langkah/id3 (simpul)', async () => {
    const akar = await ambil('/api/langkah/id3');
    assert.equal(akar.status, 200);
    assert.match(akar.body.langkah[0].hasil, /0,9816/);
    const lebih = await ambil('/api/langkah/id3?simpul=tepat_sasaran:LEBIH');
    assert.equal(lebih.status, 200);
    assert.ok(lebih.body.langkah.some((l) => /penguasaan_bola \(terpilih\)/.test(l.judul) && /0,0293/.test(l.hasil)));
  });

  test('D3 lewat GET /api/id3/kedalaman', async () => {
    const { body } = await ambil('/api/id3/kedalaman');
    const [, k1, k2] = body.kurva;
    assert.equal(k1.daun, 3);
    assert.equal(k2.daun, 9);
    dekat(k1.akurasiUji * 100, 78.87, 'k1', 0.005);
    dekat(k2.akurasiUji * 100, 78.87, 'k2', 0.005);
  });

  test('R1/R2 lewat GET /api/id3 (evaluasiAturan)', async () => {
    const { body } = await ambil('/api/id3');
    const r1 = body.evaluasiAturan.find((a) => a.id === 'tepat_sasaran=KURANG/penguasaan_bola=TERTEKAN');
    const r2 = body.evaluasiAturan.find((a) => a.id === 'tepat_sasaran=SAMA/penguasaan_bola=DOMINAN');
    assert.deepEqual([r1.kelas, r1.latihTidak, r1.latihN, r1.ujiBenar, r1.ujiN], ['TIDAK', 121, 124, 54, 57]);
    assert.deepEqual([r2.kelas, r2.latihTidak, r2.latihN, r2.ujiBenar, r2.ujiN], ['TIDAK', 19, 37, 13, 22]);
  });

  test('T1–T4 lewat GET /api/id3/telusur/:kode/:idPemain', async () => {
    const harapan = { T1: ['MENANG', 'MENANG', 'TP'], T2: ['TIDAK', 'KALAH', 'TN'], T3: ['MENANG', 'SERI', 'FP'], T4: ['TIDAK', 'MENANG', 'FN'] };
    for (const [id, [prediksi, hasil, jenis]] of Object.entries(harapan)) {
      const t = cariKasus(id).terapkan;
      const { status, body } = await ambil(`/api/id3/telusur/${t.kode}/${t.idPemain}`);
      assert.equal(status, 200, id);
      assert.deepEqual([body.prediksi, body.hasil, body.jenis], [prediksi, hasil, jenis], id);
    }
  });
});
