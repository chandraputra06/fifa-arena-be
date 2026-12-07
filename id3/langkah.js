// Langkah perhitungan ID3 untuk panel "Langkah Perhitungan" di web (rumus → substitusi → hasil).
// Mengikuti simpul atau kasus yang sedang aktif. Semua angka dihitung dan diformat di sini (gaya Indonesia).
//
// Bentuk satu langkah:
//   { judul, awam, rumus?: string[], substitusi?: string[], hasil?: string,
//     tabel?: { kolom: string[], baris: string[][], kanan: number[] }, catatan?: string }

import { pohonDengan, simpulDariJalur, latihId3, telusurMatch, PILIHAN_POHON } from '../analisis.js';
import { analisisMini, OPSI_MINI } from './mini.js';
import { cariKasus } from './kasus.js';
import { angka } from '../format.js';

export class GalatLangkah extends Error {
  constructor(pesan) {
    super(pesan);
    this.status = 400;
  }
}

const n4 = (x) => angka(x, 4);
const persen1 = (x) => (x === null || x === undefined ? '-' : `${angka(x * 100, 1)}%`);
const teksJalur = (jalur) => jalur.map(([a, v]) => `${a} = ${v}`).join(', ');

// ---------------------------------------------------------------- potongan rumus
function teksEntropy(dist) {
  const n = (dist.MENANG ?? 0) + (dist.TIDAK ?? 0);
  if (n === 0) return 'H = 0 (tanpa data)';
  const suku = ['MENANG', 'TIDAK'].filter((c) => dist[c]).map((c) => `(${dist[c]}/${n})·log₂(${dist[c]}/${n})`);
  return suku.length === 1 ? `H = −${suku[0]} = 0 (murni)` : `H = −${suku.join(' − ')}`;
}
const teksDist = (dist) => `${(dist.MENANG ?? 0) + (dist.TIDAK ?? 0)} baris: ${dist.MENANG ?? 0} MENANG, ${dist.TIDAK ?? 0} TIDAK`;

function langkahEntropy(judul, dist, H, awam) {
  return {
    judul,
    awam: awam ?? 'Entropy mengukur kebingungan. 0 berarti hasilnya pasti (satu warna saja), 1 berarti 50:50 seperti lempar koin.',
    rumus: ['H(S) = −Σ pᵢ·log₂(pᵢ)'],
    substitusi: [teksDist(dist), teksEntropy(dist)],
    hasil: `H(S) = ${n4(H)}`,
  };
}

// Gain satu atribut lengkap: entropy tiap nilai, rata-rata terbobot, lalu gain.
function langkahGainAtribut(rg, N, { terpilih = false } = {}) {
  const muncul = rg.rincian.filter((r) => r.n > 0);
  const suku = muncul.map((r) => `${r.n}/${N}·${n4(r.H)}`).join(' + ');
  return {
    judul: `Gain ${rg.atribut}${terpilih ? ' (terpilih)' : ''}`,
    awam: `Bagi baris ke keranjang menurut ${rg.atribut}. Hitung entropy tiap keranjang, rata-ratakan sesuai ukurannya, lalu lihat berapa kebingungan yang hilang.`,
    rumus: ['Sisa = Σ (|S_v| / |S|)·H(S_v)', 'Gain(S, A) = H(S) − Sisa'],
    tabel: {
      kolom: ['Nilai', 'n', 'MENANG', 'TIDAK', 'H(S_v)', '(n/N)·H'],
      baris: rg.rincian.map((r) => [r.nilai, `${r.n}`, `${r.MENANG}`, `${r.TIDAK}`, n4(r.H), n4(r.bobotH)]),
      kanan: [1, 2, 3, 4, 5],
    },
    substitusi: [
      `Sisa = ${suku || '0'} = ${n4(rg.sisa)}`,
      `Gain = ${n4(rg.hInduk)} − ${n4(rg.sisa)} = ${n4(rg.gain)}`,
    ],
    hasil: `Gain(${rg.atribut}) = ${n4(rg.gain)}`,
  };
}

function langkahBandingGain(daftarGain, dipilih) {
  const urut = [...daftarGain].sort((a, b) => b.gain - a.gain);
  return {
    judul: 'Bandingkan gain',
    awam: 'ID3 selalu memilih pertanyaan yang paling banyak mengurangi kebingungan, yaitu gain terbesar. Kalau seri, dipilih yang lebih dulu di daftar fitur.',
    tabel: {
      kolom: ['Atribut', 'Gain'],
      baris: urut.map((g) => [g.atribut === dipilih ? `${g.atribut} (terpilih)` : g.atribut, n4(g.gain)]),
      kanan: [1],
    },
    hasil: dipilih ? `Pecah menurut ${dipilih}` : 'Tidak dipecah',
  };
}

function langkahDaun(simpul, judul) {
  const menang = simpul.distribusi.MENANG ?? 0;
  return {
    judul,
    awam: 'Simpul ini tidak dipecah lagi, jadi menjadi daun. Kelasnya adalah kelas terbanyak di simpul ini.',
    substitusi: [teksDist(simpul.distribusi), `${teksEntropy(simpul.distribusi)}${simpul.entropy > 0 ? ` = ${n4(simpul.entropy)}` : ''}`, `Berhenti karena ${simpul.alasan}`],
    hasil: simpul.n
      ? `Daun: ${simpul.kelas} (keyakinan ${persen1(simpul.keyakinan)}, ${menang} dari ${simpul.n} menang)`
      : `Daun: ${simpul.kelas} (tanpa data, ikut mayoritas induk)`,
  };
}

// Simpul lengkap: entropy, gain tiap atribut, perbandingan, keputusan.
function langkahSimpulLengkap(simpul, judulSimpul) {
  if (simpul.jenis === 'daun') {
    return [langkahDaun(simpul, `${judulSimpul}: daun`)];
  }
  return [
    langkahEntropy(`${judulSimpul}: entropy`, simpul.distribusi, simpul.entropy),
    ...simpul.rincianGain.map((g) => langkahGainAtribut(g, simpul.n, { terpilih: g.atribut === simpul.atribut })),
    langkahBandingGain(simpul.rincianGain, simpul.atribut),
    {
      judul: `Buat cabang ${simpul.atribut}`,
      awam: 'Setiap nilai atribut menjadi satu cabang. Cabang yang masih tercampur akan diperiksa lagi dengan atribut yang tersisa.',
      tabel: {
        kolom: ['Cabang', 'n', 'MENANG', 'TIDAK', 'H'],
        baris: simpul.cabang.map(({ nilai, simpul: s }) => [`${simpul.atribut} = ${nilai}`, `${s.n}`, `${s.distribusi.MENANG}`, `${s.distribusi.TIDAK}`, n4(s.entropy)]),
        kanan: [1, 2, 3, 4],
      },
      hasil: `${simpul.cabang.length} cabang`,
    },
  ];
}

// ---------------------------------------------------------------- simpul di pohon
// jalur: [[atribut, nilai], ...]. Simpul sebelum tujuan diringkas, simpul tujuan dirinci lengkap.
export function langkahSimpul({ pohon: jenis = 'kedalaman2', jalur = [], data = 'asli' } = {}) {
  let akar;
  let keterangan;
  if (data === 'mini') {
    akar = analisisMini().pohon;
    keterangan = 'Contoh mini 12 baris';
  } else if (data === 'asli') {
    if (!PILIHAN_POHON[jenis]) throw new GalatLangkah(`pohon harus salah satu dari: ${Object.keys(PILIHAN_POHON).join(', ')}.`);
    akar = pohonDengan(PILIHAN_POHON[jenis]);
    keterangan = `Data latih asli, pohon ${jenis}`;
  } else {
    throw new GalatLangkah('data harus asli atau mini.');
  }
  const tujuan = simpulDariJalur(akar, jalur);
  if (!tujuan) throw new GalatLangkah('simpul tidak ada di pohon ini. Contoh: simpul=tepat_sasaran:LEBIH,penguasaan_bola:DOMINAN');

  const langkah = [];
  for (let i = 0; i < jalur.length; i++) {
    const s = simpulDariJalur(akar, jalur.slice(0, i));
    const g = s.rincianGain.find((x) => x.atribut === s.atribut);
    langkah.push({
      judul: i === 0 ? 'Akar' : `Simpul ${teksJalur(jalur.slice(0, i))}`,
      awam: 'Simpul di atas jalur ini. Rinciannya bisa dilihat dengan memilih simpul itu.',
      substitusi: [teksDist(s.distribusi), `H = ${n4(s.entropy)}`, `Gain terbesar: ${s.atribut} (${n4(g.gain)})`],
      hasil: `Ikuti cabang ${jalur[i][0]} = ${jalur[i][1]}`,
    });
  }
  langkah.push(...langkahSimpulLengkap(tujuan, jalur.length ? `Simpul ${teksJalur(jalur)}` : 'Akar'));

  if (tujuan.jenis === 'daun' && jalur.length) {
    langkah.push({
      judul: 'Baca sebagai aturan',
      awam: 'Jalur dari akar ke daun dibaca sebagai satu aturan jika–maka.',
      substitusi: [`JIKA ${jalur.map(([a, v]) => `${a} = ${v}`).join(' DAN ')} MAKA ${tujuan.kelas}`],
      hasil: `${tujuan.kelas} (keyakinan ${persen1(tujuan.keyakinan)})`,
    });
  }

  return {
    metode: 'id3',
    ringkas: `${keterangan}, ${jalur.length ? `simpul ${jalur.map(([a, v]) => `${a} = ${v}`).join(' → ')}` : 'akar'}`,
    langkah,
  };
}

// ---------------------------------------------------------------- contoh mini
export function langkahMini(atribut = null) {
  const m = analisisMini();
  const daftar = atribut ? m.gain.filter((g) => g.atribut === atribut) : m.gain;
  if (atribut && !daftar.length) throw new GalatLangkah(`atribut ${atribut} tidak dikenal.`);
  const langkah = [
    langkahEntropy('Keranjang awal: entropy 12 baris', m.distribusi, m.entropy,
      `Ada ${m.distribusi.MENANG} bola hijau (MENANG) dan ${m.distribusi.TIDAK} bola abu (TIDAK) dalam satu keranjang. Seberapa bingung kita menebak warnanya?`),
    ...daftar.map((g) => langkahGainAtribut(g, m.n, { terpilih: g.atribut === m.akar })),
  ];
  if (!atribut) {
    langkah.push(langkahBandingGain(m.gain, m.akar));
    langkah.push({
      judul: 'Cabang murni → berhenti',
      awam: 'Setelah ditanya soal tembakan, setiap keranjang tinggal satu warna. Tidak ada lagi yang perlu ditanyakan.',
      tabel: {
        kolom: ['Daun', 'n', 'Kelas', 'Alasan'],
        baris: m.pohon.cabang.map(({ nilai, simpul: s }) => [`${m.akar} = ${nilai}`, `${s.n}`, s.kelas, s.alasan]),
        kanan: [1],
      },
      hasil: `Pohon: 1 pertanyaan (${m.akar}), ${m.statistik.daun} daun`,
    });
  }
  return { metode: 'id3', ringkas: atribut ? `Contoh mini, gain ${atribut}` : 'Contoh mini 12 baris', langkah };
}

// ---------------------------------------------------------------- telusur & prediksi
export function langkahTelusur(t) {
  const langkah = t.jalur.map((j, i) => (j.atribut
    ? {
      judul: `${i + 1}. ${i === 0 ? 'Akar' : 'Simpul'}: tanya ${j.atribut}`,
      awam: `Di simpul ini ID3 hanya melihat ${j.atribut}. Fitur lain diabaikan.`,
      substitusi: [teksDist(j.distribusi), `${j.atribut} = ${j.nilai}`],
      hasil: `Ke cabang ${j.nilai}`,
    }
    : {
      judul: `${i + 1}. Sampai di daun`,
      awam: 'Daun memberi tebakan: kelas terbanyak di daun itu, beserta seberapa yakin.',
      substitusi: [teksDist(j.distribusi), `Berhenti karena ${j.alasan}`],
      hasil: `Prediksi ${j.kelas} (keyakinan ${persen1(t.keyakinan)})`,
    }));
  if (t.fiturDiabaikan?.length) {
    langkah.push({
      judul: 'Fitur yang diabaikan',
      awam: 'ID3 hanya bertanya di sepanjang jalurnya. Fitur yang tidak ada di jalur tidak memengaruhi tebakan sama sekali.',
      substitusi: t.fiturDiabaikan.map((f) => `${f} = ${t.input?.[f] ?? t.fitur?.[f]}`),
      hasil: `${t.fiturDiabaikan.length} fitur tidak dipakai`,
    });
  }
  if (t.hasil) {
    langkah.push({
      judul: 'Bandingkan dengan hasil asli',
      awam: 'Label MENANG hanya untuk hasil MENANG. SERI dan KALAH sama-sama dihitung TIDAK.',
      substitusi: [`Skor ${t.skor}: ${t.pemain} ${t.hasil} melawan ${t.lawan}`, `Label = ${t.label}, prediksi = ${t.prediksi}`],
      hasil: `${t.benar ? 'Benar' : 'Salah'} (${t.jenis})`,
    });
  }
  return langkah;
}

// ---------------------------------------------------------------- playground
export function langkahPlayground(hasil) {
  const akar = hasil.pohon;
  return {
    metode: 'id3',
    ringkas: `Playground, ${hasil.n} baris`,
    langkah: akar.jenis === 'cabang'
      ? langkahSimpulLengkap(akar, 'Akar')
      : [langkahEntropy('Akar: entropy', akar.distribusi, akar.entropy), langkahDaun(akar, 'Akar langsung menjadi daun')],
  };
}

// ---------------------------------------------------------------- kasus
export function langkahKasus(id) {
  const k = cariKasus(id);
  if (!k) throw new GalatLangkah(`kasus ${id} tidak ada. Pilihan: M1, M2, P1, D1, D2, D3, R1, R2, T1–T4.`);
  const t = k.terapkan;
  let hasil;
  switch (id[0]) {
    case 'M':
      hasil = langkahMini(t.atribut);
      break;
    case 'P':
      hasil = langkahPlayground(latihId3(t.baris, { maksKedalaman: t.maksKedalaman ?? OPSI_MINI.maksKedalaman, minSampel: t.minSampel ?? OPSI_MINI.minSampel }));
      break;
    case 'D':
      hasil = Array.isArray(t.pohon)
        ? {
          metode: 'id3',
          ringkas: 'Kedalaman 1 vs 2',
          langkah: t.pohon.map((p) => {
            const pohon = pohonDengan(PILIHAN_POHON[p]);
            return {
              judul: `Pohon ${p}`,
              awam: 'Bandingkan kelas daun dengan kelas simpul induknya di level 1.',
              tabel: {
                kolom: ['Cabang akar', 'Kelas', 'Daun di bawahnya'],
                baris: pohon.cabang.map(({ nilai, simpul: s }) => [
                  `tepat_sasaran = ${nilai}`, s.kelas,
                  s.jenis === 'cabang' ? s.cabang.map((c) => `${c.nilai}: ${c.simpul.kelas} ${persen1(c.simpul.keyakinan)}`).join(' · ') : '(daun)',
                ]),
                kanan: [],
              },
              hasil: pohon.cabang.every(({ simpul: s }) => s.jenis === 'daun' || s.cabang.every((c) => c.simpul.kelas === s.kelas))
                ? 'Kelas daun sama dengan induknya' : 'Ada daun yang kelasnya berubah',
            };
          }),
        }
        : langkahSimpul({ pohon: t.pohon, jalur: t.simpul });
      break;
    case 'R':
      hasil = langkahSimpul({ pohon: 'kedalaman2', jalur: t.aturan });
      break;
    case 'T': {
      const tel = telusurMatch(t.kode, t.idPemain);
      hasil = { metode: 'id3', ringkas: `Telusur ${t.kode}, ${tel.pemain} vs ${tel.lawan}`, langkah: langkahTelusur(tel) };
      break;
    }
    default:
      throw new GalatLangkah(`kasus ${id} belum punya langkah.`);
  }
  return { ...hasil, kasus: id };
}
