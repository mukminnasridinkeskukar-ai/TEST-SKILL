/**
 * TEST-SKILL - Seed Master Data Kompetensi & Skill
 *
 * Menjalankan db/seed-master-kompetensi.sql pada database yang ditunjuk
 * DATABASE_URL (gunakan DATABASE_URL OWNER dari Neon Console). Berkas seed
 * berisi seluruh master data dari MASTER KOMPETENSI.xlsx (9 profesi):
 *   - 55 skill uji (kategori/area kompetensi per profesi, standar kelulusan 75)
 *   - 799 master kompetensi
 *   - 799 komponen skill (bobot rata per kategori, total 100.00)
 *   - 5 indikator standar yang sama untuk semua kompetensi aktif
 *
 * Sifatnya ADITIF dan IDEMPOTEN: aman dijalankan berulang; data yang sudah
 * ada tidak diubah dan tidak diduplikasi.
 *
 * Cara pakai:
 *   cd api
 *   npm run seed:master
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { loadEnvFile } = require('../lib/env');

loadEnvFile(path.join(__dirname, '..'));

const { pool, q1 } = require('../lib/db');

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[seed-master] DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi nilai DATABASE_URL (owner dari Neon Console).');
    process.exit(1);
  }

  const sqlPath = path.join(__dirname, 'seed-master-kompetensi.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  console.log('[seed-master] menjalankan db/seed-master-kompetensi.sql ...');
  await pool.query(sql);
  console.log('[seed-master] seed selesai.');

  const counts = await q1(
    `SELECT
       (SELECT count(*)::int FROM skills WHERE deleted_at IS NULL)                                    AS skills,
       (SELECT count(*)::int FROM competencies WHERE deleted_at IS NULL)                              AS competencies,
       (SELECT count(*)::int FROM skill_competencies)                                                 AS components,
       (SELECT count(*)::int FROM competency_indicators)                                              AS indicators`
  );
  console.log(`[seed-master] Total master data saat ini:`);
  console.log(`[seed-master]   - Skill (kategori kompetensi) : ${counts.skills}`);
  console.log(`[seed-master]   - Kompetensi                    : ${counts.competencies}`);
  console.log(`[seed-master]   - Komponen skill                : ${counts.components}`);
  console.log(`[seed-master]   - Indikator kompetensi          : ${counts.indicators}`);

  await pool.end();
  console.log('[seed-master] Selesai.');
}

main().catch(err => {
  console.error('[seed-master] GAGAL:', err.message);
  process.exit(1);
});
