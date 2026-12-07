// Pohon keputusan ID3 (ditulis manual, tanpa library ML).
//
//   Entropy(S)   = −Σ p_i log2 p_i
//   Gain(S, A)   = Entropy(S) − Σ_v (|S_v| / |S|) Entropy(S_v)
//
// Aturan (PRD.md bagian 4, tidak berubah di PRD_REVISI_ID3.md):
//   - atribut dengan gain terbesar dipilih; gain seri → urutan atribut di daftar fitur
//   - cabang dibuat untuk SETIAP nilai atribut (dari seluruh data)
//   - berhenti jika: simpul murni, atribut habis, kedalaman = maksKedalaman, atau sampel < minSampel
//   - daun = kelas mayoritas (seri → MENANG); cabang tanpa data = mayoritas induk
//
// Setiap simpul diberi id dari jalurnya, mis. "akar" atau "tepat_sasaran=LEBIH/penguasaan_bola=DOMINAN".
// Dengan begitu simpul yang sama punya id yang sama di pohon kedalaman 1, 2, maupun pohon penuh.

export const URUTAN_KELAS = ['MENANG', 'TIDAK'];

// Kode alasan sebuah simpul menjadi daun (dipakai web untuk ikon/warna) beserta teksnya.
export const ALASAN_DAUN = {
  murni: 'simpul murni (semua baris satu kelas)',
  atribut_habis: 'atribut habis',
  kedalaman_maks: 'kedalaman maksimum tercapai',
  sampel_kurang: 'sampel kurang dari batas minimum',
  kosong: 'cabang tanpa data (memakai mayoritas induk)',
};

// ---------------------------------------------------------------- dasar
export function hitungDistribusi(baris) {
  const dist = Object.fromEntries(URUTAN_KELAS.map((k) => [k, 0]));
  for (const b of baris) dist[b.label] = (dist[b.label] ?? 0) + 1;
  return dist;
}

export function entropyDariDistribusi(dist) {
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  let h = 0;
  for (const jumlah of Object.values(dist)) {
    if (jumlah === 0) continue;
    const p = jumlah / total;
    h -= p * Math.log2(p);
  }
  return h;
}

export const entropy = (baris) => entropyDariDistribusi(hitungDistribusi(baris));

// Kelas mayoritas; seri → kelas yang lebih dulu di URUTAN_KELAS (MENANG). Tanpa data → null.
export function mayoritas(dist) {
  const kelas = [...new Set([...URUTAN_KELAS, ...Object.keys(dist).sort()])];
  let terbaik = null;
  for (const c of kelas) {
    if ((dist[c] ?? 0) === 0) continue;
    if (terbaik === null || dist[c] > dist[terbaik]) terbaik = c;
  }
  return terbaik;
}

const jumlahKelasMuncul = (dist) => Object.values(dist).filter((x) => x > 0).length;
const keyakinan = (dist, kelas, n) => (n > 0 ? (dist[kelas] ?? 0) / n : null);

// ---------------------------------------------------------------- gain
// Gain satu atribut beserta rincian tiap nilai. Kalau `daftarNilai` diberikan, semua nilai itu
// tetap muncul walaupun n = 0 (H = 0, bobot = 0). Tanpa daftarNilai: hanya nilai yang muncul.
export function rinciGain(baris, atribut, daftarNilai = null) {
  const nilai = daftarNilai ?? [...new Set(baris.map((b) => b[atribut]))].sort();
  const N = baris.length;
  const hInduk = entropy(baris);
  let sisa = 0;
  const rincian = nilai.map((v) => {
    const dist = hitungDistribusi(baris.filter((b) => b[atribut] === v));
    const n = dist.MENANG + dist.TIDAK;
    const H = entropyDariDistribusi(dist);
    const bobot = N > 0 ? n / N : 0;
    sisa += bobot * H;
    return { nilai: v, n, MENANG: dist.MENANG, TIDAK: dist.TIDAK, H, bobot, bobotH: bobot * H };
  });
  return { atribut, hInduk, sisa, gain: hInduk - sisa, rincian };
}

// Nama lama, tetap tersedia.
export const gain = rinciGain;

// ---------------------------------------------------------------- membangun pohon
const idDariJalur = (jalur) => (jalur.length ? jalur.map((s) => `${s.atribut}=${s.nilai}`).join('/') : 'akar');

// Inti ID3. `catat(langkah)` dipanggil berurutan persis seperti rekursi ID3 berjalan
// (depth-first: satu cabang diselesaikan sampai daun sebelum pindah ke cabang berikutnya).
function bangunInti(baris, atribut, opsi, catat) {
  const { nilaiFitur, maksKedalaman = 2, minSampel = 20 } = opsi;
  if (!nilaiFitur) throw new TypeError('opsi.nilaiFitur wajib diisi (daftar nilai tiap atribut).');

  function bangun(data, sisaAtribut, kedalaman, mayorInduk, jalur) {
    const id = idDariJalur(jalur);
    const dist = hitungDistribusi(data);
    const n = data.length;
    const h = entropyDariDistribusi(dist);
    const dasar = { id, n, distribusi: dist, entropy: h, kedalaman, jalur };
    catat({ jenis: 'periksa', simpul: id, kedalaman, jalur, n, distribusi: dist, entropy: h });

    let kodeAlasan = null;
    if (n === 0) kodeAlasan = 'kosong';
    else if (jumlahKelasMuncul(dist) === 1) kodeAlasan = 'murni';
    else if (sisaAtribut.length === 0) kodeAlasan = 'atribut_habis';
    else if (kedalaman >= maksKedalaman) kodeAlasan = 'kedalaman_maks';
    else if (n < minSampel) kodeAlasan = 'sampel_kurang';

    if (kodeAlasan) {
      const kelas = n === 0 ? mayorInduk : mayoritas(dist);
      const alasan = {
        murni: 'simpul murni',
        atribut_habis: 'atribut habis',
        kedalaman_maks: `kedalaman = ${maksKedalaman}`,
        sampel_kurang: `sampel ${n} < ${minSampel}`,
        kosong: 'cabang tanpa data (mayoritas induk)',
      }[kodeAlasan];
      const daun = { ...dasar, jenis: 'daun', kelas, keyakinan: keyakinan(dist, kelas, n), kodeAlasan, alasan };
      catat({ jenis: 'daun', simpul: id, kelas, keyakinan: daun.keyakinan, kodeAlasan, alasan });
      return daun;
    }

    const mayor = mayoritas(dist);
    const daftarGain = sisaAtribut.map((a) => rinciGain(data, a, nilaiFitur[a]));
    let terbaik = daftarGain[0];
    for (const g of daftarGain) if (g.gain > terbaik.gain) terbaik = g; // seri → urutan atribut
    const seri = daftarGain.filter((g) => g !== terbaik && Math.abs(g.gain - terbaik.gain) < 1e-12).map((g) => g.atribut);

    catat({ jenis: 'gain', simpul: id, daftarGain });
    catat({
      jenis: 'pilih', simpul: id, atribut: terbaik.atribut, gain: terbaik.gain,
      alasan: seri.length ? `gain seri dengan ${seri.join(', ')}; dipilih yang lebih dulu di daftar fitur` : 'gain terbesar',
    });

    const nilaiCabang = nilaiFitur[terbaik.atribut];
    catat({
      jenis: 'cabang', simpul: id, atribut: terbaik.atribut,
      cabang: terbaik.rincian.map((r) => ({
        nilai: r.nilai, simpul: idDariJalur([...jalur, { atribut: terbaik.atribut, nilai: r.nilai }]), n: r.n,
      })),
    });

    const cabang = nilaiCabang.map((v) => ({
      nilai: v,
      simpul: bangun(
        data.filter((b) => b[terbaik.atribut] === v),
        sisaAtribut.filter((a) => a !== terbaik.atribut),
        kedalaman + 1,
        mayor,
        [...jalur, { atribut: terbaik.atribut, nilai: v }],
      ),
    }));

    return {
      ...dasar,
      jenis: 'cabang',
      atribut: terbaik.atribut,
      kelas: mayor,
      keyakinan: keyakinan(dist, mayor, n),
      gain: Object.fromEntries(daftarGain.map((g) => [g.atribut, g.gain])),
      rincianGain: daftarGain,
      cabang,
    };
  }

  return bangun(baris, atribut, 0, mayoritas(hitungDistribusi(baris)), []);
}

// opsi: { nilaiFitur (wajib), maksKedalaman = 2, minSampel = 20 }
export function bangunPohon(baris, atribut, opsi) {
  return bangunInti(baris, atribut, opsi, () => {});
}

// Pohon yang sama dengan bangunPohon, ditambah daftar langkah berurutan untuk animasi "pohon tumbuh".
// opsi: { atribut (wajib), nilaiFitur (wajib), maksKedalaman = 2, minSampel = 20 }
// Jenis langkah: periksa → (daun) atau (gain → pilih → cabang → anak-anaknya ...).
export function bangunPohonBertahap(baris, opsi) {
  const { atribut, ...sisa } = opsi;
  if (!Array.isArray(atribut)) throw new TypeError('opsi.atribut wajib berupa daftar atribut.');
  const langkah = [];
  const pohon = bangunInti(baris, atribut, sisa, (l) => langkah.push({ nomor: langkah.length + 1, ...l }));
  return { pohon, langkah };
}

// ---------------------------------------------------------------- memakai pohon
export function prediksi(pohon, x) {
  let simpul = pohon;
  while (simpul.jenis === 'cabang') {
    const c = simpul.cabang.find((cb) => cb.nilai === x[simpul.atribut]);
    if (!c) return simpul.kelas; // nilai tak dikenal → mayoritas simpul
    simpul = c.simpul;
  }
  return simpul.kelas;
}

// Jalur dari akar sampai daun untuk satu baris, beserta distribusi tiap simpul dan keyakinan daun.
export function telusuri(pohon, baris) {
  const jalur = [];
  let simpul = pohon;
  let lengkap = true;
  for (;;) {
    const entri = {
      id: simpul.id, kedalaman: simpul.kedalaman, jenis: simpul.jenis, n: simpul.n,
      distribusi: simpul.distribusi, entropy: simpul.entropy, kelas: simpul.kelas,
    };
    if (simpul.jenis === 'daun') {
      jalur.push({ ...entri, kodeAlasan: simpul.kodeAlasan, alasan: simpul.alasan });
      break;
    }
    const nilai = baris[simpul.atribut];
    jalur.push({ ...entri, atribut: simpul.atribut, nilai });
    const c = simpul.cabang.find((cb) => cb.nilai === nilai);
    if (!c) {
      lengkap = false; // nilai tak dikenal: berhenti di simpul ini
      break;
    }
    simpul = c.simpul;
  }
  const akhir = simpul;
  return {
    kelas: akhir.kelas,
    lengkap,
    jalur,
    fiturDipakai: jalur.filter((j) => j.atribut).map((j) => j.atribut),
    daun: {
      id: akhir.id, n: akhir.n, distribusi: akhir.distribusi, kelas: akhir.kelas,
      keyakinan: akhir.keyakinan, alasan: akhir.alasan ?? null,
    },
  };
}

// Semua daun, urut kiri → kanan.
export function daftarDaun(pohon) {
  const hasil = [];
  (function jalan(s) {
    if (s.jenis === 'daun') hasil.push(s);
    else s.cabang.forEach((c) => jalan(c.simpul));
  })(pohon);
  return hasil;
}

const teksSyarat = (jalur) => (jalur.length ? jalur.map((s) => `${s.atribut}=${s.nilai}`).join(' DAN ') : 'SELALU');

// Aturan "jika–maka" dari setiap daun (urutan cabang sesuai urutan nilai).
export function aturan(pohon) {
  return daftarDaun(pohon).map((d) => ({
    id: d.id,
    syarat: d.jalur,
    kelas: d.kelas,
    n: d.n,
    teks: `${teksSyarat(d.jalur)} -> ${d.kelas} (n=${d.n})`,
  }));
}

export function statistikPohon(pohon) {
  let simpul = 0, daun = 0, kedalaman = 0;
  (function jalan(s) {
    simpul++;
    kedalaman = Math.max(kedalaman, s.kedalaman);
    if (s.jenis === 'daun') daun++;
    else s.cabang.forEach((c) => jalan(c.simpul));
  })(pohon);
  return { simpul, daun, kedalaman };
}

const akurasi = (pohon, data) => {
  const benar = data.filter((b) => prediksi(pohon, b) === b.label).length;
  return { benar, akurasi: data.length ? benar / data.length : 0 };
};

// ---------------------------------------------------------------- evaluasi
export const SKENARIO_KEDALAMAN = [
  { nama: 'kedalaman 0 (tebak mayoritas)', maksKedalaman: 0, minSampel: 20 },
  { nama: 'kedalaman 1', maksKedalaman: 1, minSampel: 20 },
  { nama: 'kedalaman 2 (dipakai)', maksKedalaman: 2, minSampel: 20, dipakai: true },
  { nama: 'kedalaman 3', maksKedalaman: 3, minSampel: 20 },
  { nama: 'kedalaman 4', maksKedalaman: 4, minSampel: 20 },
  { nama: 'pohon penuh', maksKedalaman: Infinity, minSampel: 0 },
];

// Akurasi latih vs uji untuk kedalaman 0–4 (minSampel 20) dan pohon penuh (tanpa batas, minSampel 0).
// opsi: { atribut, nilaiFitur }
export function kurvaKedalaman(latih, uji, opsi) {
  return SKENARIO_KEDALAMAN.map((sk) => {
    const pohon = bangunPohon(latih, opsi.atribut, { nilaiFitur: opsi.nilaiFitur, maksKedalaman: sk.maksKedalaman, minSampel: sk.minSampel });
    const st = statistikPohon(pohon);
    const l = akurasi(pohon, latih);
    const u = akurasi(pohon, uji);
    return {
      nama: sk.nama,
      dipakai: Boolean(sk.dipakai),
      maksKedalaman: Number.isFinite(sk.maksKedalaman) ? sk.maksKedalaman : null,
      minSampel: sk.minSampel,
      simpul: st.simpul,
      daun: st.daun,
      kedalaman: st.kedalaman,
      benarLatih: l.benar,
      akurasiLatih: l.akurasi,
      benarUji: u.benar,
      akurasiUji: u.akurasi,
      celah: l.akurasi - u.akurasi,
    };
  });
}

// Untuk setiap daun (aturan): seberapa yakin di data latih, dan seberapa sering benar di data uji.
export function evaluasiAturan(pohon, uji) {
  const hitung = new Map();
  for (const b of uji) {
    const t = telusuri(pohon, b);
    if (!t.lengkap) continue;
    const h = hitung.get(t.daun.id) ?? { n: 0, benar: 0 };
    h.n++;
    if (t.kelas === b.label) h.benar++;
    hitung.set(t.daun.id, h);
  }
  return daftarDaun(pohon).map((d) => {
    const h = hitung.get(d.id) ?? { n: 0, benar: 0 };
    return {
      id: d.id,
      syarat: d.jalur,
      teks: teksSyarat(d.jalur),
      kelas: d.kelas,
      latihN: d.n,
      latihMenang: d.distribusi.MENANG,
      latihTidak: d.distribusi.TIDAK,
      keyakinanLatih: d.keyakinan,
      ujiN: h.n,
      ujiBenar: h.benar,
      akurasiUji: h.n ? h.benar / h.n : null,
    };
  });
}

// Komposisi hasil asli (MENANG/SERI/KALAH) pada prediksi yang salah.
// FP = diprediksi MENANG padahal TIDAK; FN = diprediksi TIDAK padahal MENANG.
// Baris uji wajib punya `label` dan `hasil` (hasil asli pertandingan).
export function analisisGalat(pohon, ujiDenganHasilAsli, { positif = 'MENANG' } = {}) {
  const kosong = () => ({ jumlah: 0, komposisi: { MENANG: 0, SERI: 0, KALAH: 0 }, baris: [] });
  const FP = kosong();
  const FN = kosong();
  for (const b of ujiDenganHasilAsli) {
    const p = prediksi(pohon, b);
    const kelompok = p === positif && b.label !== positif ? FP : p !== positif && b.label === positif ? FN : null;
    if (!kelompok) continue;
    kelompok.jumlah++;
    kelompok.komposisi[b.hasil] = (kelompok.komposisi[b.hasil] ?? 0) + 1;
    kelompok.baris.push(b);
  }
  return { FP, FN };
}
