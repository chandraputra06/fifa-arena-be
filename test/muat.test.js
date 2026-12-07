// Tes lokasi folder data: DATA_DIR, path monorepo, dan repo server sendirian (server/dataset).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BERKAS_CSV, DIR_DATA, tentukanDirData } from '../data/muat.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIR_DATA_REPO = resolve(__dirname, '..', '..', 'data');
const FILE_MUAT = resolve(__dirname, '..', 'data', 'muat.js');

// Monorepo: data/ ada di root. Repo server sendirian: hanya dataset/.
const DI_MONOREPO = existsSync(join(DIR_DATA_REPO, BERKAS_CSV.peserta));

// Salin hanya CSV yang dipakai (dari folder data yang sedang aktif) ke folder baru.
function salinDataset(tujuan) {
  for (const relatif of Object.values(BERKAS_CSV)) {
    mkdirSync(dirname(join(tujuan, relatif)), { recursive: true });
    cpSync(join(DIR_DATA, relatif), join(tujuan, relatif));
  }
}

// Jalankan muat.js di proses terpisah supaya DATA_DIR dibaca ulang saat modul dimuat.
function jalankanMuat(env) {
  const kode = `const m = await import(${JSON.stringify(FILE_MUAT)});
    console.log(JSON.stringify({ dir: m.DIR_DATA, n: m.tabelMatch().length }));`;
  const keluaran = execFileSync(process.execPath, ['--input-type=module', '-e', kode], {
    env: { ...process.env, DATA_DIR: '', ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(keluaran);
}

test('tanpa DATA_DIR: memakai data/ di monorepo (path lama)', { skip: !DI_MONOREPO && 'bukan monorepo' }, () => {
  assert.equal(tentukanDirData({ env: {} }), DIR_DATA_REPO);
  if (!process.env.DATA_DIR) assert.equal(DIR_DATA, DIR_DATA_REPO);
  const r = jalankanMuat({});
  assert.equal(r.dir, DIR_DATA_REPO);
  assert.equal(r.n, 1088);
});

test('dengan DATA_DIR: membaca CSV dari folder itu', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'fifa-data-'));
  try {
    salinDataset(join(tmp, 'dataset'));
    assert.equal(tentukanDirData({ env: { DATA_DIR: join(tmp, 'dataset') } }), join(tmp, 'dataset'));
    const r = jalankanMuat({ DATA_DIR: join(tmp, 'dataset') });
    assert.equal(r.dir, join(tmp, 'dataset'));
    assert.equal(r.n, 1088);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('DATA_DIR salah: galat menyebut path dan DATA_DIR', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'fifa-kosong-'));
  try {
    assert.throws(() => jalankanMuat({ DATA_DIR: tmp }), /Berkas data tidak ditemukan[\s\S]*DATA_DIR/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('repo server sendirian tanpa DATA_DIR: memakai dataset/ di sebelah kode', () => {
  if (!DI_MONOREPO) assert.equal(DIR_DATA, resolve(__dirname, '..', 'dataset'));
  const tmp = mkdtempSync(join(tmpdir(), 'fifa-be-'));
  try {
    salinDataset(join(tmp, 'dataset'));
    assert.equal(tentukanDirData({ env: {}, dirKode: join(tmp, 'data') }), join(tmp, 'dataset'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
