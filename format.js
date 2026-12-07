// Helper tampilan terminal: format angka gaya Indonesia, tabel teks, dan warna brand.

const PAKAI_WARNA = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const kode = (n) => (s) => (PAKAI_WARNA ? `\x1b[${n}m${s}\x1b[0m` : String(s));

export const warna = {
  lime: kode('38;5;155'),  // Electric Lime #B6F23D (pendekatan 256 warna)
  sage: kode('38;5;108'),  // Muted Sage #8C9A90
  menang: kode('38;5;48'), // WIN #2EE58F
  kalah: kode('38;5;203'), // LOSS #F24E4E
  warn: kode('38;5;214'),  // WARN #F5B82E
  tebal: kode('1'),
};

const cacheFormat = new Map();
function formatter(desimal) {
  if (!cacheFormat.has(desimal)) {
    cacheFormat.set(desimal, new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: desimal,
      maximumFractionDigits: desimal,
    }));
  }
  return cacheFormat.get(desimal);
}

// 0.91953 → "0,9195"; 1234.5 → "1.234,5000"
export function angka(x, desimal = 4) {
  if (x === null || x === undefined) return '-';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : x < 0 ? '−∞' : 'NaN';
  return formatter(desimal).format(x).replace('-', '−');
}

export const bulat = (x) => angka(x, 0);
export const persen = (x, desimal = 2) => `${angka(x * 100, desimal)}%`;
export const rupiah = (x) => `Rp${angka(x, 0)}`;

const panjang = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').length;
const padKanan = (s, w) => String(s) + ' '.repeat(Math.max(0, w - panjang(s)));
const padKiri = (s, w) => ' '.repeat(Math.max(0, w - panjang(s))) + String(s);

// rata: array 'k' (kiri) / 'n' (kanan, untuk angka). Default: kolom pertama kiri, lainnya kanan.
export function tabel(header, baris, rata = null) {
  const semua = [header, ...baris];
  const lebar = header.map((_, j) => Math.max(...semua.map((b) => panjang(b[j] ?? ''))));
  const ra = rata ?? header.map((_, j) => (j === 0 ? 'k' : 'n'));
  const tulis = (b) => b.map((sel, j) => (ra[j] === 'k' ? padKanan(sel ?? '', lebar[j]) : padKiri(sel ?? '', lebar[j]))).join('  ');
  const garis = warna.sage(lebar.map((w) => '─'.repeat(w)).join('  '));
  return ['  ' + warna.tebal(tulis(header)), '  ' + garis, ...baris.map((b) => '  ' + tulis(b))].join('\n');
}

export function judul(teks) {
  const garis = '═'.repeat(Math.max(60, panjang(teks) + 4));
  console.log('\n' + warna.lime(garis));
  console.log(warna.lime(warna.tebal(`  ${teks}`)));
  console.log(warna.lime(garis));
}

export function subjudul(teks) {
  console.log('\n' + warna.lime('▸ ') + warna.tebal(teks));
}

export const tulis = (teks = '') => console.log(teks === '' ? '' : '  ' + teks);
export const catatan = (teks) => console.log('  ' + warna.sage(teks));
